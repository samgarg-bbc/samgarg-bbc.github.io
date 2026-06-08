document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Announcements");
  await GWB.loadAdminMessages();
  await GWB.renderAnnouncementsFeed("announcements-feed");
});
