# App Review: answers to "Guideline 2.1 – Information Needed"

Paste the text between the lines into **App Store Connect → App Review Information → Notes**, fill
in the demo account (two **TODO**s; the field takes 4,000 characters), attach the screen recording, and resubmit.

---

1. SCREEN RECORDING
Attached: build 21 on a physical iPad mini (A17 Pro), iPadOS 27.2.1. From launch: safety notice; aircraft and loading; VFR route with weather and airspace; creating an account; navigation mode with the demo flight; ending it; deleting the account. Joined on is a clip from build 22 (same sign-in code): logging in to the demo account, then saving and reopening a route. It starts at the sign-in form, after a mistyped email. Trimmed; sound removed.

2. PURPOSE AND AUDIENCE
For any private pilot flying light aircraft under visual flight rules (VFR). It is a public app: anyone can use it, and no club membership is needed. Before flight: weight and balance, route, weather, airspace and obstacle checks, a printable briefing and an ICAO flight plan. In flight: a moving map with airspace, frequencies, nearby airfields and warnings (traffic, terrain, airspace, fuel). It replaces paper sheets and several websites. It is a planning aid, not certified navigation equipment.

3. HOW TO USE IT
- Planning needs no account: accept the safety notice, pick an aircraft (e.g. "Piper PA-28-161 (generic)"), enter people and fuel, then a departure and arrival (e.g. ESOW, ESSB). Use Next between steps.
- Or on the route map: tap an airport > "Depart from here", then another > "Add as destination". The suggested VFR route can be kept, flown direct or undone.
- Navigation mode and saving need an account. Demo (pilot account): TODO email / TODO password
- Other account types: club admins (manage their own club's members and aircraft) and our site admin. They get an extra Admin page and are appointed by us or a club, not at sign-up. Admin logins aren't included because they show real members' personal data; please tell us if you need to review that page.
- Last step > "Start navigation" > accept > "Demo flight" (4x speed; no real flight needed).
- Delete account: Profile > Delete account, or https://www.flightplanningtool.com/delete-account.html

4. EXTERNAL SERVICES
- Our backend (Songer Consulting AB, on Railway): accounts, saved data and the data below. Resend: emails.
- Optional Sign in with Apple and Google; email/password also works.
- NOAA aviationweather.gov: METAR/TAF. Open-Meteo: forecasts, elevation.
- openAIP: airspace, airfields, reporting points, obstacles outside Sweden.
- OpenStreetMap, Overpass, self-hosted Protomaps: maps, runways.
- adsb.lol: nearby traffic. LFV/Swedish AIP: IFR points, navaids, obstacles, NOTAMs.
- Wikimedia Commons: credited aircraft photos.
- Anthropic (Claude), from our server: suggests standard values for unknown aircraft models, marked AI-suggested, for the pilot to check against the handbook. Only the model code and any aircraft name typed by the pilot are sent.
- Umami: website statistics. The app loads its script, but it is set to count only www.flightplanningtool.com.
No payments, in-app purchases, ads or cross-app tracking.

5. REGIONAL DIFFERENCES
Features are the same everywhere; data coverage varies. Sweden only: IFR points, navaids, Sweden Control sector frequencies, NOTAMs and the LFV filing link. Obstacles: Swedish AIP in Sweden; openAIP (unofficial, incomplete) elsewhere. Not offered in mainland China.

6. REGULATED INDUSTRY / THIRD-PARTY MATERIAL
We provide pilot information, not air navigation services. Sources and licences: OpenStreetMap and adsb.lol (ODbL), openAIP (CC BY-NC 4.0), Open-Meteo (CC BY 4.0), NOAA (US public domain), Wikimedia Commons (per photo). Swedish AIP data and NOTAMs come from LFV's public AROWeb site.
No public feed or messaging. Pilots' own aircraft, routes and flights are private, but a pilot can share a route by link: anyone with it sees the route, its name and who shared it, until the pilot stops sharing. Club admins enter their club's aircraft (including registrations), which are public, even without an account; changes are logged and admins can remove aircraft. There is no in-app reporting or blocking.

---

## Recording the screen (item 1): the iPad, over USB

**Before:** install build **21** from TestFlight (open the app's page there and check the build number).
Have a throwaway account's details ready, for creating and then deleting it. Turn on Do Not Disturb
and keep the iPad unlocked. Delete and reinstall the app if the safety notice should be shown (that
clears what is kept on the iPad). Don't show personal details or type a real password with the
characters visible.

**Record:** on the Mac, QuickTime Player → File → New Movie Recording → the menu beside the record
button → **Screen/Camera: the iPad**. Click record, then on the iPad, slowly (2–4 minutes in all):

1. Start from the home screen and open the app (it must begin with the launch).
2. Accept the safety notice; pick an aircraft; enter the pilot's weight and the fuel.
3. On the route map, tap ESOW → **Depart from here**, then ESSB → **Add as destination**. Show the
   suggested route, the weather and the height above ground.
4. Create the throwaway account (or sign in to it) and show it signed in.
5. Last step → **Start navigation** → accept, also the location request → **Demo flight**; let it fly
   for 20–30 s; **End flight** → Close.
6. Profile → **Delete account** (the throwaway one, never the demo account) → confirm.
7. Stop the recording, save it, watch it through, then attach it in App Store Connect (App Review
   Information → Attachment).
