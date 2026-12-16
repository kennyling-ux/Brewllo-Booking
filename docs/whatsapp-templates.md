# WhatsApp message templates

Submit these in Meta Business Manager > WhatsApp Manager > Message templates, category **Utility**,
language **English**. The names must match exactly. Each template with a button uses one **URL button**
whose URL is `https://YOUR-DOMAIN/{{1}}` (dynamic suffix): the app fills in the person's own link.

Until they're approved, leave `WHATSAPP_TOKEN` empty: messages go by email, and every booking page has a
**Message Brewllo** button that opens WhatsApp with the booking code filled in.

| Template | Body ({{n}} = variables in order) | Button |
| --- | --- | --- |
| `booking_confirmed` | Hi {{1}}, you're booked at Brewllo: {{2}} on {{3}}. Booking code {{4}}. Invite friends so they can pick their own food and drinks: {{5}} | View my booking |
| `guest_joined` | Hi {{1}}, you've joined {{2}}'s booking at Brewllo on {{3}} (code {{4}}). Pick or change your order, or leave the booking, from your link. | My order |
| `group_headcount_reminder` | Hi {{1}}, {{2}} of {{3}} have ordered. Orders close {{4}}. Share your invite link so everyone gets their pick in. | See who has ordered |
| `group_final_order` | Hi {{1}}, orders are closed: {{2}} joined and {{3}} ordered for {{4}}. Please confirm so we can start prepping. | Confirm |
| `group_converted` | Hi {{1}}, not enough people joined for a group, so your booking is now a table for {{2}} on {{3}}. Your slot and every order are kept. | View booking |
| `table_confirm_today` | Hi {{1}}, are you still coming to Brewllo tonight at {{2}} ({{3}})? Please confirm or cancel. | Confirm or cancel |
| `booking_reminder` | Hi {{1}}, see you at Brewllo on {{2}}. {{3}} | View booking |
| `booking_changed` | Hi {{1}}, the Brewllo booking is now {{2}} on {{3}}. | View booking |
| `booking_cancelled` | Hi {{1}}, the Brewllo booking on {{2}} (code {{3}}) is cancelled. {{4}} | (none) |
| `guest_removed` | Hi {{1}}, {{2}} removed you from their Brewllo booking on {{3}}. | (none) |
| `payment_needed` | Hi {{1}}, {{2}} for your booking on {{3}} needs paying online. | Pay now |
| `manage_links` | Hi {{1}}, here are your Brewllo bookings: {{2}} | (none) |

Cost: utility messages in Malaysia are about RM0.06 each (rate since 1 October 2026). About 3 messages
per guest at 300 guests a month is roughly RM50 a month.
