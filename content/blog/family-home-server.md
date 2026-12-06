---
title: A family home server, written for families
slug: family-home-server
hero: /img/blog/family-home-server/hero.webp
date: 2026-12-02
order: 6
summary: Why I built a home for our media and photos, what broke along the way, and how another family can start small without building a second job.
---

A family server sounds like something that belongs in an office cupboard. Mine began with a simpler question: could the things my family already owns be easier to find and enjoy together?

I wanted music on a phone, films on the living-room TV, and a place for family photos. I also wanted some say in how those things are organised and protected. So I built jhub, a family media hub that runs on a computer at home.

![jhub Home videos on a phone with a Continue watching row](/img/blog/family-home-server/phone-home.webp "The Video tab on a phone: home videos we filmed ourselves, with Continue watching. (Showcase sample content.)")

I designed the system and direct its development; AI coding agents write much of the code. I make the product decisions, read the reports, and verify and deploy changes. The result has grown well beyond what a first home server needs. This is the story of why I built it, what it cost in attention, and what I would tell a family starting with one small problem.

## Why keep a server at home?

A server is just a computer that provides something to other devices. A home server might hold a photo library or play music to a phone. It can be an old computer, a small dedicated box, or a ready-made storage appliance. Mine is a used desktop with extra storage.

The appeal is having a shared home for things we already have: music I own, our media library, and family photos. Instead of passing files around, a person can open an app and find them. Each person can have their own experience while the household shares the same underlying machine.

There is also a practical reason to care where the files live. A service can change its price or remove a feature. A home server gives me more control over the software and the files, though it also makes me responsible when a disk fails or an update goes wrong.

Control is not the same as a guarantee of privacy. Family photos need access rules, updates and backups. A server at home still needs careful handling, especially if anyone can reach it from outside the house.

## What our family uses

::diagram family-home-server-architecture "Everything runs on one used desktop at home. Selected data is backed up to copies in the same house, not to a copy somewhere else."

The media library brings together films and shows the family can watch. The music side holds music I own, playlists and listening features. The phone app makes the library usable away from the computer; the TV app makes it usable with a remote from the sofa.

![The jhub Family album: a grid of eight everyday photos](/img/blog/family-home-server/web-library.webp "Images: the family album in one grid, from corridor plants to hawker lunch. (Showcase sample content.)")

That last distinction matters. A remote is not a mouse. A button that is easy to tap on a phone can be awkward to reach on a television. A family member should be able to choose something and press play without knowing which service stores the file.

![A home video playing in the browser](/img/blog/family-home-server/web-playback.webp "A home video playing in the browser, with the player right under the title. (Showcase sample content.)")

Photos have their own library. The server also runs scheduled backups for selected data, including photos and application data. Those copies need to be checked: a scheduled job can fail, and a copy is only useful if it can be restored.

![The jhub Admin overview with storage, backup, family accounts and health checks](/img/blog/family-home-server/admin-overview.webp "Admin: storage, last backup, family accounts and health checks on one calm screen. (Showcase sample content.)")

There are some more experimental jobs on the same computer, including a small local AI model for limited tasks. It is an extra, not a requirement for a family server. It shares resources with the media system, so it has to wait when those resources are needed elsewhere. Movie night gets priority.

For children, the important question is what a parent can actually see and control. Give children appropriate accounts and access only to suitable material; check the controls in the software you choose and test what a child can open. A shared device deserves particular care. Do not assume that a hidden playlist or a separate profile makes every underlying file private.

## When a playlist problem hid for six days

![A music album page on a phone with its track list](/img/blog/family-home-server/android-music.webp "Music: an album page on a phone. Band and album names are made up for this showcase.")

One of the most useful lessons came from a system that appeared to work. Music still played, so nobody had a reason to complain. Meanwhile, a playlist synchronisation job was repeatedly deleting and recreating playlists. It ran for six days, used a full processor core and filled the logs with errors.

The immediate problem was a bad assumption. When the software could not read a playlist's sharing state, a fallback produced an answer that made many playlists look shared. The next pass tried to make them private again. The same decision repeated, and temporary playlist folders accumulated until their names became too long.

The fix came in two passes. The sync was changed to edit playlists in place where possible and to avoid treating a failed read as proof that something needed deleting. A limit was added to the remaining recreate operation. After the first deployment, the real worker log showed another compatibility issue, so that was corrected too. The cleanup reduced hundreds of extra folders, and the errors stopped in the observed check.

The larger fix was visibility. A daily health check now looks for things such as unusual error volume, high idle processor use and repeated worker warnings. It is intended to alert the people responsible when something needs attention. A green screen in an app does not tell you that the work behind it is healthy.

## Backups, updates and a way back

Another surprise was less dramatic: a nightly backup grew to around 40 GB and timed out. It included generated music-video files that would take roughly three days of computing to recreate. The change was to move those large outputs out of the nightly archive and use an incremental mirror on a hard disk instead. That copies new or changed files rather than packing the whole collection each night.

There is a trade-off: a mirror that also copies deletions can faithfully remove a file from the copy after it is deleted from the source. It is not a substitute for keeping older versions when recovery from an accidental deletion matters. Check both the job result and the kind of mistake the backup can actually recover from.

Updates deserve an escape route too. Before a jhub deployment, the process includes a data backup; the deployment notes record the previous working version and how to return to it. That is a rollback plan, not a promise that every change is automatically reversible. If an update changes stored data, the data backup and the app version both matter. The useful question before pressing update is: “If this goes wrong, what exactly will I restore, and how?”

My own copies are in the same house. That helps with some disk failures and mistakes, but it does not protect against losing the whole house. Not every family member's photo library is included in the current backup arrangement, and media is not all backed up. Those are real limits, not details to hide behind the word “backup.” For irreplaceable photos, another family may decide that an encrypted copy kept elsewhere is worth the cost and effort.

## What does it cost?

There is no honest single price for a home server. Mine started with a used desktop and later gained a large hard drive and cooling; your family may already have a computer or may prefer a ready-made appliance. Storage usually becomes a meaningful purchase as a library grows. Buy space for the original files and the backup copies you actually plan to keep.

Electricity is a recurring cost. A computer that runs all day uses energy even when nobody is watching. To estimate it, measure its average power in watts, multiply by 24 and by 30, divide by 1,000, then multiply by your electricity price per kilowatt-hour. For example, an average of 30 watts is about 21.6 kWh in a 30-day month; use your own measured figure and tariff for a bill estimate. Drives spinning up and heavier jobs change the average.

Some software can be used without a subscription, but hardware, replacement disks and electricity are not free. Neither is time. Someone has to install updates, investigate alerts, check backups and answer “why won't it play?” A paid service may be the better choice for a family that does not want that responsibility. The value here is control and a setup shaped around our household, not a guaranteed saving.

## A small way to begin

You do not need custom apps or a rack of equipment. Pick one family need, choose a tool with a clear setup guide, and ask a technically confident friend or local professional for help if you want it. Agree who will maintain it before everyone depends on it.

1. **Pick one job and a device.** For example, put a small collection of family photos on a spare computer or a suitable storage appliance. Check its condition, power use and available space first.
2. **Make a separate copy before moving anything.** Keep the originals until you have checked the new library. Decide where a second copy will live and how often it will be updated; consider an encrypted copy away from home for things you cannot replace.
3. **Set up access for the people who need it.** Use separate accounts where available, strong passwords and updates. Start on home Wi-Fi; get help with secure remote access if you need it, and avoid opening services to the internet without understanding the risks.
4. **Try a real family task.** Find a photo on a phone, or play an owned song on the TV. Ask the person using it what was confusing. Check parental settings if children will use it.
5. **Practise recovery.** Restore a test file from the backup and open it. Write down who to contact and the basic steps to recover. Only then consider adding another service.

![Five home-server steps from picking one job and making a copy to testing family use and restoring a file](/img/blog/family-home-server/start-small.svg "Start with one job, a separate copy and a recovery test before adding another service.")

A week of ordinary use will teach you more than a long shopping list. If the first job creates more work than value, it is fine to stop there.

## What I would keep in mind

Build for the people holding the remote, not the person looking at the server dashboard. Test the whole journey: find something, play it, pause it and return later. A successful installation does not prove that a family can use it comfortably.

Make failures visible, but keep alerts useful. The playlist problem could run for days because playback still worked. On the other hand, a warning during a backup can be a false alarm. An alert should help someone decide what to do, not teach them to ignore their phone.

Finally, keep a way back. A backup that has never been restored is an unanswered question; an update without a previous version and a data recovery plan is a gamble. The server is there to support family life. The better it works, the less anyone else should have to think about the computer behind it.
