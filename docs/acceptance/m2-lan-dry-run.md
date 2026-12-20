# LAN dry run checklist (Milestone 2)

The goal is to try the one path the four-tab run didn't cover: players on their own phones or laptops on the same Wi-Fi. This is a check of the room, not a playtest. Nobody needs to play well, and one person can hold two devices.

## Setup
1. On the Mac: `npm run room:lan -- --new`. The terminal prints the room code, the player address (`http://<this Mac's Wi-Fi address>:5174`) and the facilitator link.
2. Open the facilitator link on the Mac only. It works as a password.
3. On each other device, join the same Wi-Fi (not a guest network, which usually blocks devices from reaching each other). Open the player address, enter the room code and take a nation.

## What to try (about 15 minutes)
- [ ] Every device loads the page and joins a different nation; the facilitator sees all four online.
- [ ] One trade: propose on one device, accept on the other. A third device can't see it.
- [ ] Close Diplomacy; every device's board shows the shipment within a second or two.
- [ ] Lock a phone's screen for 30 seconds, then unlock: it still controls its seat.
- [ ] Turn a phone's Wi-Fi off and on: it reconnects; the facilitator's light goes grey then green.
- [ ] Use a rejoin code to move one seat to another device; the old device says it lost the seat.
- [ ] Pause from the facilitator; a player's action is held; resume.
- [ ] Play on to the final scores with whatever orders (closing phases with missing orders is fine).
- [ ] On the facilitator console, click **Download command log** at the end.

## What to send back
- Anything that looked wrong, with the device and browser (for example "iPhone, Safari: Orders tab cut off").
- Whether text and buttons were usable on the smallest phone.
- The downloaded command log. Replaying it checks that the game matches the engine.

## Notes
- The room uses plain HTTP and trusts everyone on the network. Use it only on a home or office network you control.
- If a device can't load the page at all, check that it's on the same network, and that the Mac's firewall allows incoming connections for Node.
