import time, requests, datetime, hashlib, hmac, random, zlib, json, datetime
import requests, zlib, json, time, subprocess, string, secrets, os, sys
from fake_useragent import FakeUserAgentError, UserAgent
from requests_auth_aws_sigv4 import AWSSigV4
from tiktok_uploader.cookies import load_cookies_from_file
from tiktok_uploader.Browser import Browser
from tiktok_uploader.bot_utils import *
from tiktok_uploader import Config, Video, eprint
from dotenv import load_dotenv


# Load environment variables
load_dotenv()

# Constants
_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/68.0.3440.106 Safari/537.36'


REQUIRED_SESSION_COOKIE_NAMES = ("sessionid", "tt-target-idc")


def wait_for_session_cookies(driver, poll_interval: float = 1.0, timeout: float = None, report_interval: float = 5.0):
	"""Poll a Selenium driver until both `sessionid` and `tt-target-idc` cookies
	are present, then return them as a list of cookie dicts.

	Shared by both the CLI login flow (Browser.get().driver) and the noVNC
	control server, which drives an undetected-chromedriver inside a container.

	Args:
		driver: Selenium WebDriver with an active TikTok page loaded.
		poll_interval: seconds between cookie checks.
		timeout: seconds to wait before giving up. None = wait forever.
		report_interval: seconds between "still waiting" progress prints.

	Returns:
		List of cookie dicts — always contains the sessionid cookie first.

	Raises:
		TimeoutError: if cookies don't appear within `timeout` seconds.
		RuntimeError: if the browser window/session dies while waiting —
			distinguishes a crashed/closed Chrome from a slow login so the
			caller can print something actionable instead of a raw
			Selenium stacktrace.
	"""
	from selenium.common.exceptions import WebDriverException

	start = time.monotonic()
	last_report = start
	collected = {}
	while True:
		try:
			if not driver.window_handles:
				raise RuntimeError(
					"Chrome window closed before login finished — it may have "
					"crashed or been closed manually. Try running login again."
				)
			for cookie in driver.get_cookies():
				if cookie["name"] in REQUIRED_SESSION_COOKIE_NAMES:
					collected[cookie["name"]] = cookie
		except WebDriverException as e:
			raise RuntimeError(
				f"Lost connection to Chrome while waiting for login "
				f"(window likely crashed or was closed): {e}"
			) from e

		if "sessionid" in collected and "tt-target-idc" in collected:
			# sessionid first for consumer convenience
			print("[login] Session cookies detected — login complete.", flush=True)
			return [collected["sessionid"], collected["tt-target-idc"]]

		now = time.monotonic()
		if timeout is not None and (now - start) > timeout:
			raise TimeoutError(
				f"Timed out after {timeout}s waiting for TikTok session cookies"
			)
		if now - last_report >= report_interval:
			elapsed = int(now - start)
			have = ", ".join(sorted(collected)) or "none yet"
			print(f"[login] Still waiting for login… ({elapsed}s elapsed, cookies seen: {have})", flush=True)
			last_report = now
		time.sleep(poll_interval)


def login(login_name: str, mobile: bool = False):
	# Check if login name is already save in file.
	cookies = load_cookies_from_file(f"tiktok_session-{login_name}")
	session_cookie = next((c for c in cookies if c["name"] == 'sessionid'), None)
	session_from_file = session_cookie is not None

	if session_from_file:
		print("Unnecessary login: session already saved!")
		return session_cookie["value"]

	# undetected-chromedriver occasionally crashes right at launch (unrelated
	# to the account/site) — retry with a fresh instance a few times before
	# giving up, instead of making the user re-run the command by hand.
	max_attempts = 3
	session_cookies = None
	browser = None
	for attempt in range(1, max_attempts + 1):
		device = "mobile" if mobile else "desktop"
		print(f"[login] Launching Chrome ({device})… (attempt {attempt}/{max_attempts})", flush=True)
		browser = Browser.get(mobile=mobile)
		print("[login] Chrome is up — opening the TikTok login page…", flush=True)
		browser.driver.get(os.getenv("TIKTOK_LOGIN_URL"))
		print("[login] Please log in in the Chrome window that just opened.", flush=True)

		try:
			session_cookies = wait_for_session_cookies(browser.driver)
			break
		except RuntimeError as e:
			print(f"[-] Chrome crashed while waiting for login: {e}", flush=True)
			Browser.reset()
			if attempt < max_attempts:
				print("[login] Retrying with a fresh Chrome instance…", flush=True)
				continue
			print("[-] Login failed after repeated Chrome crashes. Try again in a bit.", flush=True)
			return None
		except TimeoutError as e:
			print(f"[-] Login failed: {e}", flush=True)
			try:
				browser.driver.quit()
			except Exception:
				pass
			return None
	session_cookie = next(c for c in session_cookies if c["name"] == "sessionid")

	print("Account successfully saved.")
	browser.save_cookies(f"tiktok_session-{login_name}", session_cookies)
	# Persist the exact UA the login browser presented, so every future
	# upload for this account reuses the same fingerprint instead of a
	# fresh random one each time.
	from tiktok_uploader.cookies import save_user_agent_to_file, save_device_to_file
	save_user_agent_to_file(browser.user_agent, f"tiktok_session-{login_name}")
	save_device_to_file("mobile" if mobile else "desktop", f"tiktok_session-{login_name}")
	browser.driver.quit()

	return session_cookie.get("value", "")


# Local Code...
def fetch_video_stats(session, item_id: str):
	"""BETA / unverified: best-effort call to TikTok's public item-detail
	endpoint for view/like/comment/share counts. This endpoint isn't
	documented anywhere the project can point to — it's the shape commonly
	used by TikTok scraping tools, not something verified against this
	project's own traffic. Never raises: returns None on anything unexpected
	so a stats failure can't take down the upload it's attached to."""
	try:
		url = f"https://www.tiktok.com/api/item/detail/?itemId={item_id}&aid=1988"
		r = session.get(url, timeout=15)
		if r.status_code != 200:
			return None
		item = r.json().get("itemInfo", {}).get("itemStruct", {})
		stats = item.get("stats") or {}
		author = item.get("author", {}).get("uniqueId")
		if not stats and not author:
			return None
		return {
			"play_count": stats.get("playCount"),
			"digg_count": stats.get("diggCount"),
			"comment_count": stats.get("commentCount"),
			"share_count": stats.get("shareCount"),
			"author_unique_id": author,
		}
	except Exception:
		return None


def _try_fill_post_info(session, publish_response, result_info: dict) -> None:
	"""BETA / unverified: best-effort extraction of the new post's id from the
	publish response, then a best-effort stats lookup. The publish endpoint's
	success payload shape beyond `status_code` isn't something this project
	has confirmed — this walks a few plausible key paths and gives up
	quietly (leaving result_info empty) rather than guessing wrong."""
	try:
		body = publish_response.json()
	except Exception:
		return
	item_id = None
	for path in (
		("data", "aweme_id"), ("data", "item_id"), ("data", "video_id"),
		("aweme_id",), ("item_id",),
	):
		node = body
		for key in path:
			if not isinstance(node, dict) or key not in node:
				node = None
				break
			node = node[key]
		if node:
			item_id = str(node)
			break
	if not item_id:
		print("[stats] Could not determine the new post's id from the publish response — "
		      "skipping post_url/stats (Beta feature, TikTok's response shape may differ).")
		return
	stats = fetch_video_stats(session, item_id)
	author = (stats or {}).get("author_unique_id")
	result_info["post_url"] = (
		f"https://www.tiktok.com/@{author}/video/{item_id}" if author
		else f"https://www.tiktok.com/video/{item_id}"
	)
	if stats:
		result_info["stats"] = stats
		print(f"[stats] {stats}")
	else:
		print("[stats] Stats endpoint returned nothing usable (Beta feature) — post_url still saved.")


def upload_video(session_user, video, title, schedule_time=0, allow_comment=1, allow_duet=0, allow_stitch=0, visibility_type=0, brand_organic_type=0, branded_content_type=0, ai_label=0, proxy=None, progress_cb=None, cover_ms=0, result_info=None):
	from tiktok_uploader.cookies import load_user_agent_from_file, save_user_agent_to_file

	def _report(stage, percent=None):
		if progress_cb:
			progress_cb(stage, percent)

	# Reuse the same User-Agent for every upload on this account instead of
	# randomizing per call — a fingerprint that changes between requests on
	# the same session is a much stronger automation signal than a static one.
	cookie_filename = f"tiktok_session-{session_user}"
	user_agent = load_user_agent_from_file(cookie_filename)
	if not user_agent:
		try:
			user_agent = UserAgent().random
		except FakeUserAgentError as e:
			user_agent = _UA
			print("[-] Could not get random user agent, using default")
		save_user_agent_to_file(user_agent, cookie_filename)

	cookies = load_cookies_from_file(f"tiktok_session-{session_user}")
	session_id = next((c["value"] for c in cookies if c["name"] == 'sessionid'), None)
	dc_id = next((c["value"] for c in cookies if c["name"] == 'tt-target-idc'), None)
	
	if not session_id:
		eprint("No cookie with Tiktok session id found: use login to save session id")
		sys.exit(1)
	if not dc_id:
		print("[WARNING]: Please login, tiktok datacenter id must be allocated, or may fail")
		dc_id = "useast2a"
	print("User successfully logged in.")
	print(f"Tiktok Datacenter Assigned: {dc_id}")
	
	print("Uploading video...")
	# Parameter validation,
	if schedule_time and (schedule_time > 864000 or schedule_time < 900):
		print("[-] Cannot schedule video in more than 10 days or less than 20 minutes")
		return False
	if len(title) > 2200:
		print("[-] The title has to be less than 2200 characters")
		return False
	if schedule_time != 0 and visibility_type == 1:
		print("[-] Private videos cannot be uploaded with schedule")
		return False

	# Check video length - 1 minute max, takes too long to run this.


	# Creating Session
	session = requests.Session()
	session.cookies.set("sessionid", session_id, domain=".tiktok.com")
	session.cookies.set("tt-target-idc", dc_id, domain=".tiktok.com")
	session.verify = True

	headers = {
		'User-Agent': user_agent,
		'Accept': 'application/json, text/plain, */*',
	}
	session.headers.update(headers)

	# Setting proxy if provided.
	if proxy:
		session.proxies = {
			"http": proxy,
			"https": proxy
		}

	_report("Creating TikTok project…", 0)
	creation_id = generate_random_string(21, True)
	project_url = f"https://www.tiktok.com/api/v1/web/project/create/?creation_id={creation_id}&type=1&aid=1988"
	r = session.post(project_url)

	if not assert_success(project_url, r):
		return False

	# get project_id
	project_id = r.json()["project"]["project_id"]
	video_id, session_key, upload_id, crcs, upload_host, store_uri, video_auth, aws_auth = upload_to_tiktok(
		video, session, progress_cb=progress_cb
	)

	url = f"https://{upload_host}/{store_uri}?uploadID={upload_id}&phase=finish&uploadmode=part"
	headers = {
		"Authorization": video_auth,
		"Content-Type": "text/plain;charset=UTF-8",
	}
	data = ",".join([f"{i + 1}:{crcs[i]}" for i in range(len(crcs))])

	if proxy:
		r = requests.post(url, headers=headers, data=data, proxies=session.proxies)
		if not assert_success(url, r):
			return False
	else:
		r = requests.post(url, headers=headers, data=data)
		if not assert_success(url, r):
			return False
	#
	# url = f"https://www.tiktok.com/top/v1?Action=CommitUploadInner&Version=2020-11-19&SpaceName=tiktok"
	# data = '{"SessionKey":"' + session_key + '","Functions":[{"name":"GetMeta"}]}'

	# ApplyUploadInner
	url = f"https://www.tiktok.com/top/v1?Action=CommitUploadInner&Version=2020-11-19&SpaceName=tiktok"
	data = '{"SessionKey":"' + session_key + '","Functions":[{"name":"GetMeta"}]}'

	r = session.post(url, auth=aws_auth, data=data)
	if not assert_success(url, r):
		return False

	# publish video
	url = "https://www.tiktok.com"
	headers = {
		"user-agent": user_agent
	}

	r = session.head(url, headers=headers)
	if not assert_success(url, r):
		return False

	headers = {
		"content-type": "application/json",
		"user-agent": user_agent
	}
	brand = ""

	if brand and brand[-1] == ",":
		brand = brand[:-1]
	markup_text, text_extra = convert_tags(title, session, user_agent)



	# Added for showing history of data changes...

	# When uploading fails please check data payload is correct...

	# data = {
	# 	"upload_param": {
	# 		"video_param": {
	# 			"text": title,
	# 			"text_extra": text_extra,
	# 			"markup_text": markup_text,
	# 			"poster_delay": 0,
	# 		},
	# 		"visibility_type": visibility_type,
	# 		"allow_comment": allow_comment,
	# 		"allow_duet": allow_duet,
	# 		"allow_stitch": allow_stitch,
	# 		"sound_exemption": 0,
	# 		"geofencing_regions": [],
	# 		"creation_id": creation_id,
	# 		"is_uploaded_in_batch": False,
	# 		"is_enable_playlist": False,
	# 		"is_added_to_playlist": False,
	# 		"tcm_params": '{"commerce_toggle_info":' + brand + "}",
	# 		"aigc_info": {
	# 			"aigc_label_type": ai_label
	# 		}
	# 	},
	# 	"project_id": project_id,
	# 	"draft": "",
	# 	"single_upload_param": [],
	# 	"video_id": video_id,
	# 	"creation_id": creation_id,
	# }


	# data = {
	# 	"post_common_info": {
	# 		"creation_id": creation_id,
	# 		"enter_post_page_from": 1,
	# 		"post_type": 3
	# 	},
	# 	"feature_common_info_list": [
	# 		{
	# 			"geofencing_regions": [],
	# 			"playlist_name": "",
	# 			"playlist_id": "",
	# 			"tcm_params": "{\"commerce_toggle_info\":{}}",
	# 			"sound_exemption": 0,
	# 			"anchors": [],
	# 			"vedit_common_info": {
	# 				"draft": "",
	# 				"video_id": video_id
	# 			},
	# 			"privacy_setting_info": {
	# 				"visibility_type": 0,
	# 				"allow_duet": 1,
	# 				"allow_stitch": 1,
	# 				"allow_comment": 1
	# 			},
	# 			"schedule_time": schedule_time + int(time.time())
	# 		}
	# 	],
	# 	"single_post_req_list": [
	# 		{
	# 			"batch_index": 0,
	# 			"video_id": video_id,
	# 			"is_long_video": 0,
	# 			"single_post_feature_info": {
	# 				"text": title,
	# 				"text_extra": text_extra,
	# 				"markup_text": title,
	# 				"music_info": {},
	# 				"poster_delay": 0,
	# 			}
	# 		}
	# 	]
	# }


	data = {
		"post_common_info": {
			"creation_id": creation_id,
			"enter_post_page_from": 1,
			"post_type": 3
		},
		"feature_common_info_list": [
			{
				"geofencing_regions": [],
				"playlist_name": "",
				"playlist_id": "",
				"tcm_params": "{\"commerce_toggle_info\":{}}",
				"sound_exemption": 0,
				"anchors": [],
				"vedit_common_info": {
					"draft": "",
					"video_id": video_id
				},
				"privacy_setting_info": {
					"visibility_type": visibility_type,
					"allow_duet": allow_duet,
					"allow_stitch": allow_stitch,
					"allow_comment": allow_comment
				}
			}
		],
		"single_post_req_list": [
			{
				"batch_index": 0,
				"video_id": video_id,
				"is_long_video": 0,
				"single_post_feature_info": {
					"text": title,
					"text_extra": text_extra,
					"markup_text": markup_text,
					"music_info": {},
					"poster_delay": cover_ms,
				}
			}
		]
	}


	# Add schedule_time to the payload if it's provided
	if schedule_time > 0:
		data["feature_common_info_list"][0]["schedule_time"] = schedule_time + int(time.time())
	
	_report("Publishing to TikTok…", None)
	uploaded = False
	while True:
		mstoken = session.cookies.get("msToken")
		# xbogus = subprocess_jsvmp(os.path.join(os.getcwd(), "tiktok_uploader", "./x-bogus.js"), user_agent, f"app_name=tiktok_web&channel=tiktok_web&device_platform=web&aid=1988&msToken={mstoken}")
		# /tiktok/web/project/post/v1/
		js_path = os.path.join(os.path.dirname(__file__), "tiktok-signature", "browser.js")
		sig_url = f"https://www.tiktok.com/api/v1/web/project/post/?app_name=tiktok_web&channel=tiktok_web&device_platform=web&aid=1988&msToken={mstoken}"
		signatures = subprocess_jsvmp(js_path, user_agent, sig_url)
		if signatures is None:
			print("[-] Failed to generate signatures")
			return False

		try:
			tt_output = json.loads(signatures)["data"]
		except (json.JSONDecodeError, KeyError) as e:
			print(f"[-] Failed to parse signature data: {str(e)}")
			return False

		project_post_dict = {
			"app_name": "tiktok_web",
			"channel": "tiktok_web",
			"device_platform": "web",
			"aid": 1988,
			"msToken": mstoken,
			"X-Bogus": tt_output["x-bogus"],
			"_signature": tt_output["signature"],
			# "X-TT-Params": tt_output["x-tt-params"],  # not needed rn.
		}

		# url = f"https://www.tiktok.com/api/v1/web/project/post/"
		url = f"https://www.tiktok.com/tiktok/web/project/post/v1/"
		r = session.request("POST", url, params=project_post_dict, data=json.dumps(data), headers=headers)
		if not assertSuccess(url, r):
			print("[-] Published failed, try later again")
			printError(url, r)
			return False

		if r.json()["status_code"] == 0:
			print(f"Published successfully {'| Scheduled for ' + str(schedule_time) if schedule_time else ''}")
			_report("Published", 100)
			uploaded = True
			if result_info is not None:
				_try_fill_post_info(session, r, result_info)
			break
		else:
			print("[-] Publish failed to Tiktok, trying again...")
			printError(url, r)
			return False
		#
		# try:
		# 	if r.json()["status_msg"] == "You are posting too fast. Take a rest.":
		# 		print("[-] You are posting too fast, try later again")
		# 		return False
		# 	print(r.json())
		# 	uploaded = True
		# 	break
		# except Exception as e:
		# 	print("[-] Waiting for TikTok to process video...")
		# 	time.sleep(1.5)  # wait 1.5 seconds before asking again.
	if not uploaded:
		print("[-] Could not upload video")
		return False
	return True
	# Check if video uploaded successfully (Tiktok has changed endpoint for this)
	# url = f"https://www.tiktok.com/api/v1/web/project/list/?aid=1988"
	#
	# r = session.get(url)
	# if not assert_success(url, r):
	# 	return False
	# # print(r.json()["infos"])
	# for j in r.json()["infos"]:
	# 	try:
	# 		if j["creationID"] == creation_id:
	# 			if j["tasks"][0]["status_msg"] == "Y project task init" or j["tasks"][0]["status_msg"] == "Success":
	# 				print("[+] Video uploaded successfully.")
	# 				return True
	# 			print(f"[-] Video could not be uploaded: {j['tasks'][0]['status_msg']}")
	# 			return False
	# 	except KeyError:
	# 		print("[-] Video could not be uploaded")
	# 		print("Response ", j)


def upload_to_tiktok(video_file, session, progress_cb=None, file_type="video"):
	url = "https://www.tiktok.com/api/v1/video/upload/auth/?aid=1988"
	r = session.get(url)
	if not assert_success(url, r):
		return False

	aws_auth = AWSSigV4(
		"vod",
		region="ap-singapore-1",
		aws_access_key_id=r.json()["video_token_v5"]["access_key_id"],
		aws_secret_access_key=r.json()["video_token_v5"]["secret_acess_key"],
		aws_session_token=r.json()["video_token_v5"]["session_token"],
	)
	# Accept either an absolute/existing path OR a filename relative to the
	# configured videos_dir. The API passes absolute paths for uploads that
	# weren't first dropped into VideosDirPath/.
	if os.path.isabs(video_file) and os.path.exists(video_file):
		video_path = video_file
	else:
		video_path = os.path.join(os.getcwd(), Config.get().videos_dir, video_file)
	with open(video_path, "rb") as f:
		video_content = f.read()
	file_size = len(video_content)
	url = f"https://www.tiktok.com/top/v1?Action=ApplyUploadInner&Version=2020-11-19&SpaceName=tiktok&FileType={file_type}&IsInner=1&FileSize={file_size}&s=g158iqx8434"

	r = session.get(url, auth=aws_auth)
	if not assert_success(url, r):
		return False

	# upload chunks
	upload_node = r.json()["Result"]["InnerUploadAddress"]["UploadNodes"][0]
	video_id = upload_node["Vid"]
	store_uri = upload_node["StoreInfos"][0]["StoreUri"]
	video_auth = upload_node["StoreInfos"][0]["Auth"]
	upload_host = upload_node["UploadHost"]
	session_key = upload_node["SessionKey"]
	chunk_size = 5242880
	chunks = []
	i = 0
	while i < file_size:
		chunks.append(video_content[i: i + chunk_size])
		i += chunk_size
	crcs = []
	upload_id = str(uuid.uuid4())
	for i in range(len(chunks)):
		chunk = chunks[i]
		crc = crc32(chunk)
		crcs.append(crc)
		url = f"https://{upload_host}/{store_uri}?partNumber={i + 1}&uploadID={upload_id}&phase=transfer"
		headers = {
			"Authorization": video_auth,
			"Content-Type": "application/octet-stream",
			"Content-Disposition": 'attachment; filename="undefined"',
			"Content-Crc32": crc,
		}

		r = session.post(url, headers=headers, data=chunk)
		if progress_cb:
			progress_cb("Uploading to TikTok…", round((i + 1) / len(chunks) * 100, 1))

	return video_id, session_key, upload_id, crcs, upload_host, store_uri, video_auth, aws_auth


def upload_photo_post(session_user, image_files, title, allow_comment=1, visibility_type=0, proxy=None, progress_cb=None):
	"""BETA / EXPERIMENTAL — photo (carousel) posts use a completely
	different TikTok API surface than video posts, and nothing in this
	project has ever exercised it against a real account. This mirrors
	upload_video()'s session/signature/publish plumbing as closely as
	possible and reuses the same chunked-upload helper (upload_to_tiktok)
	per image with file_type="image", but the publish payload shape
	(post_type=2 / image_post_info) is a best-effort guess, not a verified
	contract. If TikTok rejects it, that will show up as a clear failure
	message here (and in the Logs output) rather than a silent no-op —
	it will NOT partially post or corrupt an account's session.
	"""
	from tiktok_uploader.cookies import load_user_agent_from_file, save_user_agent_to_file

	def _report(stage, percent=None):
		if progress_cb:
			progress_cb(stage, percent)

	cookie_filename = f"tiktok_session-{session_user}"
	user_agent = load_user_agent_from_file(cookie_filename)
	if not user_agent:
		try:
			user_agent = UserAgent().random
		except FakeUserAgentError:
			user_agent = _UA
		save_user_agent_to_file(user_agent, cookie_filename)

	cookies = load_cookies_from_file(cookie_filename)
	session_id = next((c["value"] for c in cookies if c["name"] == 'sessionid'), None)
	dc_id = next((c["value"] for c in cookies if c["name"] == 'tt-target-idc'), None)
	if not session_id:
		eprint("No cookie with Tiktok session id found: use login to save session id")
		return False
	dc_id = dc_id or "useast2a"

	if len(title) > 2200:
		print("[-] The title has to be less than 2200 characters")
		return False
	if not (2 <= len(image_files) <= 35):
		print("[-] Photo posts need between 2 and 35 images")
		return False

	session = requests.Session()
	session.cookies.set("sessionid", session_id, domain=".tiktok.com")
	session.cookies.set("tt-target-idc", dc_id, domain=".tiktok.com")
	session.verify = True
	session.headers.update({"User-Agent": user_agent, "Accept": "application/json, text/plain, */*"})
	if proxy:
		session.proxies = {"http": proxy, "https": proxy}

	_report("Creating TikTok project…", 0)
	creation_id = generate_random_string(21, True)
	project_url = f"https://www.tiktok.com/api/v1/web/project/create/?creation_id={creation_id}&type=2&aid=1988"
	r = session.post(project_url)
	if not assert_success(project_url, r):
		return False
	project_id = r.json().get("project", {}).get("project_id")

	images = []
	for idx, img_path in enumerate(image_files):
		_report(f"Uploading image {idx + 1}/{len(image_files)}…", round(idx / len(image_files) * 100, 1))
		try:
			result = upload_to_tiktok(img_path, session, file_type="image")
			if not result:
				print(f"[-] Failed to upload image {idx + 1}")
				return False
			image_id, session_key, upload_id, crcs, upload_host, store_uri, image_auth, aws_auth = result
		except Exception as e:
			print(f"[-] Failed to upload image {idx + 1}: {e}")
			return False

		finish_url = f"https://{upload_host}/{store_uri}?uploadID={upload_id}&phase=finish&uploadmode=part"
		headers = {"Authorization": image_auth, "Content-Type": "text/plain;charset=UTF-8"}
		data = ",".join([f"{i + 1}:{crcs[i]}" for i in range(len(crcs))])
		r = session.post(finish_url, headers=headers, data=data)
		if not assert_success(finish_url, r):
			return False

		commit_url = "https://www.tiktok.com/top/v1?Action=CommitUploadInner&Version=2020-11-19&SpaceName=tiktok"
		commit_data = '{"SessionKey":"' + session_key + '","Functions":[{"name":"GetMeta"}]}'
		r = session.post(commit_url, auth=aws_auth, data=commit_data)
		if not assert_success(commit_url, r):
			return False

		images.append({"image_id": image_id})

	markup_text, text_extra = convert_tags(title, session, user_agent)

	_report("Publishing photo post…", None)
	mstoken = session.cookies.get("msToken")
	js_path = os.path.join(os.path.dirname(__file__), "tiktok-signature", "browser.js")
	sig_url = f"https://www.tiktok.com/api/v1/web/project/post/?app_name=tiktok_web&channel=tiktok_web&device_platform=web&aid=1988&msToken={mstoken}"
	signatures = subprocess_jsvmp(js_path, user_agent, sig_url)
	if signatures is None:
		print("[-] Failed to generate signatures")
		return False
	try:
		tt_output = json.loads(signatures)["data"]
	except (json.JSONDecodeError, KeyError) as e:
		print(f"[-] Failed to parse signature data: {e}")
		return False

	project_post_dict = {
		"app_name": "tiktok_web", "channel": "tiktok_web", "device_platform": "web", "aid": 1988,
		"msToken": mstoken, "X-Bogus": tt_output["x-bogus"], "_signature": tt_output["signature"],
	}
	data = {
		"post_common_info": {"creation_id": creation_id, "enter_post_page_from": 1, "post_type": 2},
		"feature_common_info_list": [{
			"geofencing_regions": [], "playlist_name": "", "playlist_id": "",
			"tcm_params": "{\"commerce_toggle_info\":{}}", "sound_exemption": 0, "anchors": [],
			"vedit_common_info": {"draft": "", "video_id": ""},
			"privacy_setting_info": {
				"visibility_type": visibility_type, "allow_duet": 0, "allow_stitch": 0,
				"allow_comment": allow_comment,
			},
		}],
		"single_post_req_list": [{
			"batch_index": 0, "is_long_video": 0,
			"single_post_feature_info": {
				"text": title, "text_extra": text_extra, "markup_text": markup_text,
				"music_info": {}, "poster_delay": 0,
				"image_post_info": {"images": images},
			},
		}],
	}
	url = "https://www.tiktok.com/tiktok/web/project/post/v1/"
	headers = {"content-type": "application/json", "user-agent": user_agent}
	r = session.request("POST", url, params=project_post_dict, data=json.dumps(data), headers=headers)
	if not assertSuccess(url, r):
		print("[-] Photo post publish failed (Beta/experimental endpoint — this is the expected way it "
		      "fails if TikTok's actual photo-post payload shape differs from this guess).")
		printError(url, r)
		return False

	try:
		body = r.json()
	except Exception:
		body = {}
	if body.get("status_code") == 0:
		print("Photo post published successfully.")
		_report("Published", 100)
		return True
	print("[-] Photo post publish returned a non-zero status_code — see raw output above.")
	printError(url, r)
	return False


if __name__ == "__main__":
	# Testing login function
	# login("test")
	ms_token = ""
	# path = os.path.join(os.getcwd(), "./x-bogus.js")
	# print(path)
	# print(user_agent)
	base_url = "https://www.tiktok.com/api/v1/web/project/post/"
	url = f"?app_name=tiktok_web&channel=tiktok_web&device_platform=web&aid=1988&msToken={ms_token}"
	# xbogus = subprocess_jsvmp(path, user_agent, url)
	# print(xbogus)

	path = os.path.join(os.path.dirname(__file__), "tiktok-signature", "browser.js")
	proc = subprocess.Popen(['node', path , base_url+url, "agent123"], stdout=subprocess.PIPE)
	output = proc.stdout.read().decode('utf-8')
	json_output = json.loads(output)["data"]
	print(json_output)
	print(f""
	      f"X-Bogus: {json_output['x-bogus']}\n"
	      f"Signature: {json_output['signature']}\n"
	      f"Signed URL: {json_output['signed_url']}\n"
	      f"X TT Params: {json_output['x-tt-params']}\n"
		  f"User Agent: {json_output['navigator']['user_agent']}\n"
	      f"")

