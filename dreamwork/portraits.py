"""One explicit public profile import. Never forward project headers to GitHub."""

import base64

import httpx2

from .store import Problem


def github_portrait(username):
    try:
        with httpx2.Client(timeout=6, follow_redirects=False, trust_env=False) as client:
            profile = client.get(f"https://api.github.com/users/{username}")
            if profile.status_code == 404:
                raise Problem(422, "No public GitHub profile found for this username.")
            profile.raise_for_status()
            user_id = int(profile.json()["id"])
            # Address the fixed GitHub image host directly, independent of remote URL fields.
            with client.stream(
                "GET", f"https://avatars.githubusercontent.com/u/{user_id}?s=96"
            ) as response:
                response.raise_for_status()
                mime = response.headers["content-type"].split(";")[0]
                if mime not in ("image/png", "image/jpeg", "image/webp"):
                    raise Problem(422, "Unsupported avatar format.")
                image = bytearray()
                for chunk in response.iter_bytes():
                    image.extend(chunk)
                    if len(image) > 256 * 1024:
                        raise Problem(422, "Avatar too large.")
                return f"data:{mime};base64," + base64.b64encode(image).decode("ascii")
    except (httpx2.HTTPError, ValueError, TypeError, KeyError):
        raise Problem(502, "Could not import that GitHub avatar. Try again later.") from None
