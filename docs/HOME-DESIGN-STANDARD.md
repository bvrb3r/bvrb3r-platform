# BVRB3R.APP design standard

Home is the reference for every new or revised screen. White surfaces, near-black text, neutral dividers, full-color media. Use design/home.css and shared controls. Keep a single obvious primary action, a clear recovery route, and an accessible name for every control. Use sentence case. Keep errors beside the action and preserve recoverable work. State must never rely on color alone.

Use 16px inputs, 48px primary actions, touch targets of at least 44px, and normal text contrast of at least 4.5 to 1. Keep keyboard focus visible. Check narrow layouts, large type, long names and reduced motion. Explicit night mode is optional. Do not dim media or emergency notices.

Sign up → email confirmation → phone verification → Home. No mandatory profile wizard. Email and SMS hints are temporary and local to the tab. All authorization comes from the server. Never persist a password, birthday or verification code in UI hints.

For a release, test signup, expired links, wrong codes, offline recovery, feed, discovery, creation, replies, messages, safety, privacy, account recovery and role boundaries in isolated staging. Check iOS Safari, Android Chrome and desktop with keyboard and screen reader. Record untested paths as open. Do not use live bookings, customer accounts, payroll, payments or production data for QA.
