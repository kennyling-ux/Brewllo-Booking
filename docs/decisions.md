# Decisions and defaults

The brief left some questions open. The app ships with these defaults; every one is a setting in
Admin > Settings unless marked otherwise, so owners can change them without code.

| Open question | Default in the app | Setting |
| --- | --- | --- |
| Groups 12 to 20, one a night, whole space for big groups? | Groups are 12 to 20, one per night. Any group can tick **Book the whole space**, which holds all 20 seats; otherwise unused seats stay open for tables. | Groups: min, max, groups per night, whole space on/off |
| Tables up to 11 or 8? | Up to 11. | Tables: max people |
| 20 seats for the whole night, or 2-hour seatings? | 2-hour seatings: a seat can be booked twice a night. Capacity is checked at the busiest moment of each booking. For whole-night seats, set seating time to e.g. 300 minutes. | Seating time |
| Close group orders 24 hours before? | Yes. | Groups: orders close |
| Whole cakes paid online in every booking type? | Yes. Only the host can add one (when booking, or later from their booking page). | Menu item: Paid online |
| Strike rules fair? | Table host with 2 strikes prepays RM12 drink credit per guest; group host with 1 strike pays the group's order online when orders close. Owners can clear strikes. | No-shows section |
| Late cancels as strikes | The brief's strike section names late **group** cancels; its refund table says tables and groups. Default: groups only, so table hosts aren't punished for answering the 3pm "still coming?" honestly. Tick Tables to include them. | "A cancel under 24 hours before counts as a strike for" |
| Refunds 24 to 48h for prepaid items, 3 to 7 days for catering | As recommended: Brewllo credit for 60 days, and 50% back for catering. | Code (`src/lib/rules.ts`) |
| When does a cake become non-refundable? | Once its notice period starts (e.g. 3 days before for a cake needing 3 days), since that's when it is ordered from the cakehouse. | Menu item: days' notice |
| Catering served at Brewllo, picked up or delivered; minimum? | Served at Brewllo: it holds seats like a booking. 10 to 20 people. Changes go through WhatsApp. | Catering: min, max |
| HitPay fee on refunds | Refunds return what was paid; any fee HitPay keeps is absorbed. Confirm with HitPay whether FPX/DuitNow refunds are automatic. | — |
| WhatsApp number and Meta verification | Not needed on day one: email and the "Message Brewllo" button work until templates are approved. | Env vars |
| Domain, brand colours, logo, photos | Placeholders: a warm dark palette, a "B" icon, and a photo-free landing hero. Add a landing photo URL in Settings and menu photos in Menu. | Settings, Menu |
| Opening days and hours | Tuesday to Sunday, starts 7pm to 9:30pm (Fri and Sat to 10pm); Monday closed. | Opening days |

Other choices:

- **Table confirm buttons** in WhatsApp open the host's booking page with Confirm and Cancel, rather
  than quick-reply buttons, so they work the same in email and need no inbound webhook.
- **Owners' alerts** go to Telegram (free). Admin push notifications were left out in favour of it.
- **Manual bookings** skip lead times and prepay but still respect seats and the group limit.
- **The app never cancels a group by itself**; owners get an alert to call the host instead.
