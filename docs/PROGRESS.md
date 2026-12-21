# Progress

| Item | State |
|---|---|
| M1 to M7, G1, G2 | Built and tested on one machine |
| Offline scorecard | Tested in Chromium with the network off |
| Wicket alerts | Sign-up rules and display tested. Not yet sent through a real push service to a real phone |
| Voice Ask | Tested with a stand-in for the microphone. Not yet tried by voice on a phone |
| AI with a real model | Guards tested against a fake model that lies, hangs and fails. Not yet run with a real key |
| Live site | Not deployed |

**Next:** deploy, set the keys, then run `pnpm test:load https://<site>` and try voice and alerts on a phone.
