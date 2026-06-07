document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Announcements");
  await GWB.loadAdminMessages();
  GWB.renderAnnouncementsFeed("announcements-feed");
});
