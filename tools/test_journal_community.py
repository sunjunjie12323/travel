"""Exercise the journal service against a disposable sync database."""
import base64
import io
import sys
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1]))
from sync_service import SyncError, SyncStore
from web.journal_community import route


POST = dict(place="贵州", title="山间", text="云开了", category="自然风光")


@pytest.fixture()
def journal(tmp_path):
    store = SyncStore(tmp_path / "journal.sqlite3")
    users = {name: store.authenticate(name, "test-journal-123", True)[1]
             for name in ("writer", "reader")}

    def call(path, user=None, body=None):
        return route(store, users.get(user), "GET" if body is None else "POST",
                     "/api/sync/journal-community/" + path, body or {})

    return call


def jpeg():
    with io.BytesIO() as data:
        meta = Image.Exif()
        meta[270] = "private image description"
        Image.new("RGB", (1500, 900), "navy").save(data, "JPEG", exif=meta)
        return "data:image/jpeg;base64," + base64.b64encode(data.getvalue()).decode()


def test_public_photos_and_withdrawal(journal):
    pid = journal("publish", "writer", dict(POST, images=[jpeg()]))["id"]
    assert journal("feed?q=贵州")["posts"][0]["images"] == 1
    for endpoint, width in (("/thumb/0", 512), ("/photo/0", 1440)):
        with Image.open(io.BytesIO(journal(pid + endpoint))) as photo:
            assert photo.width == width
            assert not photo.getexif()
    with pytest.raises(SyncError) as err:
        journal(pid + "/withdraw", "reader", {})
    assert err.value.status == 403
    journal(pid + "/withdraw", "writer", {})
    for suffix in ("", "/photo/0", "/thumb/0"):
        with pytest.raises(SyncError) as err:
            journal(pid + suffix)
        assert err.value.status == 404


@pytest.mark.parametrize("change", [
    {"privateOnly": True}, {"author": "reader"}, {"text": " "},
    {"images": ["invalid"]}, {"title": "春" * 55},
])
def test_invalid_publish(journal, change):
    with pytest.raises(SyncError):
        journal("publish", "writer", dict(POST, **change))
    assert not journal("feed")["posts"]


def test_community_actions_and_access(journal):
    with pytest.raises(SyncError):
        journal("publish", None, POST)
    pid = journal("publish", "writer", POST)["id"]
    assert journal("feed?tab=mine", "writer")["posts"][0]["owned"]
    assert not journal("feed?tab=mine", "reader")["posts"]
    assert not journal("feed?category=旅行手记")["posts"]
    for op, key in (("like", "liked"), ("save", "saved")):
        with pytest.raises(SyncError):
            journal(pid + "/" + op, None, {key: True})
        for _ in range(2):
            journal(pid + "/" + op, "reader", {key: True})
    assert journal("feed?tab=saved", "reader")["posts"][0]["likes"] == 1
    assert not journal("feed?tab=saved", "writer")["posts"]
    journal(pid + "/comment", "reader", {"text": "好美"})
    cid = journal(pid)["comments"][0]["id"]
    journal(pid + "/remove-comment", "writer", {"id": cid})
    assert not journal(pid)["comments"]
    journal(pid + "/flag", "reader", {})
    assert not journal("feed", "reader")["posts"]
    assert journal("feed")["posts"]


def test_page_boundaries(journal, monkeypatch):
    import web.journal_community as community

    for i in range(20):
        monkeypatch.setattr(community.time, "time", lambda: 1750000000 + i * 100)
        journal("publish", "writer", dict(POST, title=str(i)))
    first = journal("feed")
    second = journal("feed?start=18")
    assert first["more"] and not second["more"]
    assert len(first["posts"]) == 18 and len(second["posts"]) == 2
    assert len({p["id"] for p in first["posts"] + second["posts"]}) == 20



def test_subscription_and_featured_discussion(journal):
    published = journal("publish", "writer", POST)["id"]
    journal("publish", "reader", dict(POST, title="读者来信"))
    assert not journal("feed?tab=following", "reader")["posts"]
    for name in ["writer", "山野来信", "writer"]:
        journal("follow", "reader", {"author": name, "following": True})
    following = journal("feed?tab=following", "reader")
    assert set(following["following"]) == {"writer", "山野来信"}
    assert [p["id"] for p in following["posts"]] == [published]
    assert not journal("feed", "writer")["following"]
    assert [p["id"] for p in journal("feed?author=writer")["posts"]] == [published]
    for name in ("reader", "missing"):
        with pytest.raises(SyncError):
            journal("follow", "reader", {"author": name, "following": True})
    journal("follow", "reader", {"author": "writer", "following": False})
    assert not journal("feed?tab=following", "reader")["posts"]
    pid = following["editions"][0]["id"]
    journal(pid + "/save", "reader", {"saved": True})
    journal(pid + "/like", "reader", {"liked": True})
    journal(pid + "/comment", "reader", {"text": "想去看看"})
    note = journal(pid, "writer")
    assert note["post"]["likes"] == 1 and not note["post"]["liked"]
    assert note["comments"][0]["text"] == "想去看看"
    assert journal("feed", "reader")["editions"][0]["saved"]
    journal(pid + "/remove-comment", "writer", {"id": note["comments"][0]["id"]})
    assert journal(pid)["comments"]
    with pytest.raises(SyncError):
        journal(pid + "/withdraw", "writer", {})
    with pytest.raises(SyncError):
        journal("note-missing/like", "reader", {"liked": True})
