# SysWatch User Guide

SysWatch watches your Windows computers and tells you, in plain language, when one needs attention and what to do about it. This guide is for people using SysWatch. Setup and development details are in the [README](./README.md).

## Getting started

1. **Open SysWatch.** Go to the address your administrator gave you (on the server computer: http://127.0.0.1:8000) and choose **Sign in**, or **Create account** if you are new.
2. **Run a Quick Health Check** (optional). The home page can check your browser and connection without installing anything. It is an estimate, not a full computer check.
3. **Connect a Windows computer.** In the dashboard, open **Agent setup**:
   - Select **Download Windows monitor** and **Generate device code**.
   - On the computer you want to monitor, right-click the ZIP, choose **Extract All**, then double-click **Install-SysWatch.cmd** in the extracted folder.
   - If Windows warns about the file, choose **Run** (or **More info**, then **Run anyway**). The monitor is not code-signed yet.
   - Paste the server address and the device code when asked.
   - On another computer, you can also open the short link shown on Agent setup (`…/get`), sign in, and download from there.
4. **Wait about 30 seconds.** The computer appears on the Overview page. From then on it reports automatically whenever someone signs in to Windows.
5. **Turn on email alerts.** On **Account**, verify your email address, then tick **Email me alerts** (and **Email me a weekly health summary** if you want one).

The **Getting started** checklist on the Overview page tracks these steps. When every step is done it shows **You're all set**; select **Hide checklist** to put it away, or **Getting started** in the sidebar to bring it back.

## The pages

| Page | What it shows | Use it when |
|---|---|---|
| **Overview** | **Needs your attention** (open alerts on every computer, most serious first), all your computers at a glance, the selected computer's health score with CPU / memory / drive meters, and a 24-hour recap | You want a quick answer to "is everything OK?" |
| **Performance** | Live readings, CPU and memory history (1 hour or 24 hours), drive space, and the programs using the most resources (if enabled) | A computer feels slow and you want to see what is happening |
| **Alerts** | Every alert with an explanation and a safe next step, a summary (active, acknowledged, resolved this week, average time to resolve), and filters | You received an alert email or want to review problems |
| **Reliability** | Crashes, unexpected shutdowns, failed services, and storage warnings from Windows, with a stability verdict and a day-by-day timeline | A computer restarts or programs crash |
| **Baseline** | How today's readings compare with what is normal for this computer | You are not sure whether a number is unusual |
| **Troubleshoot** | Step-by-step checks for common problems (slow, memory, storage, internet, crashes) | You want guided help rather than numbers |
| **Health checks** | Your saved browser Quick Health Check results and their trend | You want to compare connection checks over time |
| **Reports** | A preview of the report, then **Download CSV** (every reading, for Excel) or **Download PDF** (a printable summary) for 24 hours or 7 days | You need to hand in or share evidence |
| **Agent setup** | Connect a new computer, see monitor versions, and manage connected computers (rename, revoke key, clear data, remove) | Adding, renaming, or removing a computer |
| **Privacy & data** | What SysWatch collects and how to remove it | Someone asks what is being monitored |
| **Account** | Your name, password, email, and notification choices | Changing your details or email settings |
| **Platform admin** | Users, audit log, backups, retention, and release readiness (administrators only) | Maintaining the SysWatch server |

Use the **Computer** menu at the top to switch which computer the pages show.

## Colours and what they mean

- **Green**: normal.
- **Amber**: worth a look (for example, drive over 85% full or memory over 80%).
- **Red**: act now, or the computer is offline.

A computer is **offline** when it has not reported for 90 seconds. Check that it is turned on, connected to the network, and that SysWatch Monitor is running.

## Emails

SysWatch only emails a verified address.

- **Alert emails** (Account → *Email me alerts*): sent once when an alert opens, with the reading, when it started, and what to do. You will not get repeats while it stays open.
- **Weekly summary** (Account → *Email me a weekly health summary*): once a week, which computers are healthy, need attention, or are offline, plus each computer's averages. Select **Send me this week's summary now** to get one immediately.
- **Verification and password reset**: single-use links that expire (24 hours and 1 hour).

If an email does not arrive, check the Spam folder and that your email shows as **Verified** on the Account page.

## Appearance and the desktop app

- **Light or dark mode:** use the switch in the top bar: the monitor icon follows your Windows setting, the sun is always light, the moon is always dark.
- **Install as an app:** in Edge or Chrome, select **Install SysWatch app** in the sidebar. SysWatch then opens from the Start menu or taskbar in its own window.

## Privacy in short

SysWatch measures performance (CPU, memory, drives, network), and only if you agreed during installation, the names of the busiest programs and limited Windows error details. It never reads your files, passwords, browsing history, or the content of what you do. Raw readings are kept for seven days. You can clear or remove a computer's data at any time on **Agent setup** or **Privacy & data**.

## Quick answers

- **"Monitor offline" but the computer is on:** sign in to Windows on that computer; SysWatch Monitor starts at sign-in. If it still does not report, run the installer again.
- **Reconnecting after Revoke key or Remove:** generate a new device code on **Agent setup**, then run the installer again on that computer. It notices the old connection no longer works and asks for the new code.
- **"SysWatchAgent.exe was not found":** the installer was opened from inside the ZIP. Extract the whole ZIP first, then run it from the extracted folder.
- **Numbers look high for a moment:** one high reading is normal. SysWatch only opens an alert when a value stays high (for example CPU above 90% for 2 minutes).
- **Forgot your password:** choose **Forgot password?** on the sign-in page and use the emailed link.
