from .cookies import load_cookies_from_file, save_cookies_to_file
from fake_useragent import UserAgent, FakeUserAgentError
import undetected_chromedriver as uc
import subprocess, threading, os


WITH_PROXIES = False

# Real, testable "mobile" login path: Chrome's DevTools mobile emulation
# (viewport + touch + this UA) makes TikTok serve its mobile web experience.
# This is NOT the native TikTok app's private protocol (X-Gorgon/X-Khronos
# signing baked into the compiled app) — that can't be reproduced without
# capturing real app traffic, which this project has no way to do. Mobile web
# is a genuine, verifiable alternative fingerprint instead.
MOBILE_USER_AGENT = (
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
)
MOBILE_EMULATION = {
    "deviceMetrics": {"width": 390, "height": 844, "pixelRatio": 3},
    "userAgent": MOBILE_USER_AGENT,
}


def _get_chrome_major_version() -> int:
    """Detect the major version of the system-installed Chrome/Chromium so
    undetected-chromedriver downloads the matching ChromeDriver binary."""
    candidates = [
        "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
        # macOS: Chrome isn't on PATH by default, only in the .app bundle.
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ]
    for binary in candidates:
        try:
            out = subprocess.check_output([binary, "--version"], stderr=subprocess.DEVNULL).decode()
            return int(out.strip().split()[-1].split(".")[0])
        except (FileNotFoundError, ValueError, IndexError):
            continue
    return 0  # fall back to latest if detection fails


class Browser:
    __instance = None

    @staticmethod
    def get(mobile: bool = False):
        # print("Browser.getBrowser() called")
        if Browser.__instance is not None and Browser.__instance.mobile != mobile:
            # Existing instance is the wrong device mode — recreate rather
            # than silently reusing a desktop session for a mobile request.
            Browser.reset()
        if Browser.__instance is None:
            with threading.Lock():
                if Browser.__instance is None:
                    # print("Creating new browser instance due to no instance found")
                    Browser.__instance = Browser(mobile=mobile)
        return Browser.__instance

    @staticmethod
    def reset():
        """Drop the singleton so the next `get()` launches a fresh Chrome
        instance. Needed after a crashed/closed browser — reusing the dead
        instance would just fail again."""
        if Browser.__instance is not None:
            try:
                Browser.__instance._driver.quit()
            except Exception:
                pass
            Browser.__instance = None

    def __init__(self, mobile: bool = False):
        if Browser.__instance is not None:
            raise Exception("This class is a singleton!")
        else:
            Browser.__instance = self
        self.mobile = mobile
        self.user_agent = ""
        options = uc.ChromeOptions()
        # Proxies not supported on login.
        # if WITH_PROXIES:
        #     options.add_argument('--proxy-server={}'.format(PROXIES[0]))
        if mobile:
            options.add_experimental_option("mobileEmulation", MOBILE_EMULATION)
        self._driver = uc.Chrome(options=options, version_main=_get_chrome_major_version())
        if mobile:
            self.user_agent = MOBILE_USER_AGENT
        else:
            self.with_random_user_agent()

    def with_random_user_agent(self, fallback=None):
        """Set random user agent.
        NOTE: This could fail with `FakeUserAgentError`.
        Provide `fallback` str to set the user agent to the provided string, in case it fails. 
        If fallback is not provided the exception is re-raised"""

        try:
            self.user_agent = UserAgent().random
        except FakeUserAgentError as e:
            if fallback:
                self.user_agent = fallback
            else:
                raise e

    @property
    def driver(self):
        return self._driver

    def load_cookies_from_file(self, filename):
        cookies = load_cookies_from_file(filename)
        for cookie in cookies:
            self._driver.add_cookie(cookie)
        self._driver.refresh()

    def save_cookies(self, filename: str, cookies:list=None):
        save_cookies_to_file(cookies, filename)


if __name__ == "__main__":
    import os
    # get current relative path of this file.
    print(os.path.dirname(os.path.abspath(__file__)))
