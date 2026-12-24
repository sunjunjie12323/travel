"""Run with python -m unittest tools.test_story_service. No network calls."""
import unittest
from unittest.mock import AsyncMock, patch

from httpx import ASGITransport, AsyncClient

from web import story_service
from web.ai_service import create_app


class StoryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app()
        self.client = AsyncClient(transport=ASGITransport(app=self.app), base_url="http://journal.local")
        self.photo = {"image": "data:image/jpeg;base64,YWJj", "caption": "海边"}

    async def asyncTearDown(self):
        await self.client.aclose()

    async def test_input(self):
        with patch.object(story_service, "generate", new_callable=AsyncMock) as ask:
            for body in [
                {}, {"photos": []}, {"photos": [self.photo]*4},
                {"photos": [self.photo], "previous": [""]*24},
                {"photos": [{"image": "https://invalid.test/private"}]},
                {"photos": [{"image": "data:image/jpeg;base64,**"}]},
            ]:
                result = await self.client.post("/storybook", json=body)
                self.assertEqual(result.status_code, 400)
            ask.assert_not_awaited()

    async def test_chapters(self):
        page = dict(heading="海边", story="白房子在海边。", focus="左", palette="日光", brush="建筑")
        cover = dict(title="《小城》", preface="我的旅行。")
        with patch.object(story_service, "generate", new_callable=AsyncMock) as ask:
            ask.side_effect = [page, {**page, "heading": "屋顶"}, cover]
            result = await self.client.post("/storybook", json={
                "photos": [self.photo, self.photo], "last": True,
                "previous": ["从前的照片"], "note": "记录颜色",
            })
            self.assertEqual(result.status_code, 200)
            book = result.json()
            self.assertEqual(book["title"], "小城")
            self.assertEqual(len(book["pages"]), 2)
            self.assertEqual(book["pages"][1]["heading"], "屋顶")
            self.assertIn("记录颜色", ask.await_args_list[0].args[1])
            self.assertIn("从前的照片", ask.await_args_list[1].args[1])
            self.assertIn("白房子在海边", ask.await_args_list[2].args[1])
            self.assertNotIn("data:image", result.text)

    async def test_partial_book(self):
        with patch.object(story_service, "generate", new_callable=AsyncMock) as ask:
            ask.return_value = dict(heading="一页", story="浅滩上。", focus="左", palette="青绿", brush="水面")
            result = await self.client.post("/storybook", json={"photos": [self.photo]})
            self.assertEqual(result.status_code, 200)
            self.assertNotIn("title", result.json())
            self.assertEqual(ask.await_count, 1)

    async def test_model_down(self):
        with patch.object(story_service, "generate", new_callable=AsyncMock) as ask:
            ask.side_effect = story_service.StoryError("模型离线")
            result = await self.client.post("/storybook", json={"photos": [self.photo]})
            self.assertEqual(result.status_code, 424)
            self.assertFalse(result.json()["ok"])
            self.assertEqual(result.json()["error"]["message"], "模型离线")

