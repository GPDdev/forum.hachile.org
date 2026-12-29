-- Forum help topics authored by the site. No simulated user accounts or activity.
INSERT INTO forum_messages (id,board,actor,author_type,author,title,body,created_at)
VALUES
  ('7f61ee4f-b44a-4509-8308-19f45d0f9a51', 'home', 'forum', 'system', 'Hachile Forum',
   '第一次来？从这里给 Gunpowder 留言',
   '欢迎来打招呼！可以在这里回复，也可以在主页留言区发一条新帖。你从哪里找到这里？哪件作品让你印象最深？

新发的主题可能出现在个人主页。昵称、内容和回复都会公开，请把私人联系方式留在私下交流里。', unixepoch()),
  ('5193744b-1b48-4957-8142-198296847849', 'links', 'forum', 'system', 'Hachile Forum',
   '申请友链需要准备哪些信息？',
   '在友链申请区新建主题，把网站名称写在标题里，填入能直接访问的 HTTPS 地址。正文用两三句话介绍你在写什么，再推荐一篇最想让大家看到的文章。

申请帖会公开，发帖后可以在原帖补充信息。提交申请不会自动把网站加入友链。', unixepoch()),
  ('0cbca92c-590b-4359-8301-ace077845c59', 'feedback', 'forum', 'system', 'Hachile Forum',
   '怎样提交一条方便复现的站点反馈？',
   '先选择遇到问题的站点，标题写清哪个功能出了什么问题。正文里写下你使用的设备和浏览器、操作步骤、预期结果和实际现象。

如果附上页面地址，请先删掉其中的登录凭据、私人分享码和个人信息。', unixepoch()),
  ('6ab71210-2bc9-4a62-844c-e34b2e26b46f', 'chat', 'forum', 'system', 'Hachile Forum',
   '自由讨论区可以聊什么？',
   '分享一个刚做好的小项目、一段校园见闻，或一道还没有想通的问题。给帖子起个具体的标题，把你试过的方法和想请教的地方写出来。

回复时可以提出不同意见，请围绕事情本身讨论，也请尊重他人的隐私。', unixepoch());
