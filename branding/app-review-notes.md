# App Review: answers to "Guideline 2.1 – Information Needed"

Paste the text between the lines into **App Store Connect → App Review Information → Notes**, fill
in the two **TODO**s, attach the screen recording, and resubmit.

---

1. SCREEN RECORDING
Attached: a recording on a physical iPhone (latest iOS). It starts by launching the app and shows: accepting the safety notice; choosing an aircraft and entering the loading; planning a route with weather and airspace; the map planner; creating an account and signing in; navigation mode with the demo flight; ending the flight; and deleting the account (Profile → Delete account).

2. PURPOSE AND AUDIENCE
Flight Planning Tool is for private pilots flying light aircraft under visual flight rules (VFR), especially club pilots in Sweden. Before a flight it does the weight and balance against the aircraft's CG envelope, plans the route with the weather (METAR/TAF and a forecast along the way), checks the airspace and obstacles on the way, prints a briefing pack and makes an ICAO flight plan to file. In flight, navigation mode is a moving map with the airspace the aircraft is in, the frequencies to call, the nearest airfields within glide and warnings (traffic, terrain, restricted areas, fuel). It replaces paper weight and balance sheets and several separate websites with one tool. It is a planning and situational-awareness aid, not certified navigation equipment, which the app states before navigation mode starts.

3. HOW TO USE IT
- Planning works without an account: accept the safety notice, pick an aircraft (e.g. "Piper PA-28-161 (generic)"), enter the people and fuel, and enter a departure and arrival (e.g. ESOW and ESSB). Each step has a Next button at the bottom.
- An account is needed for navigation mode and for saving routes and flights. Demo account: TODO email / TODO password.
- Navigation mode: on the last step tap "Start navigation", accept the terms, and tap "Demo flight": it flies the route at 4× speed, so no real flight or location is needed.
- Account deletion: Profile (the person icon at the top) → Delete account. It's also at https://www.flightplanningtool.com/delete-account.html.

4. EXTERNAL SERVICES
- Our own backend (Songer Consulting AB, hosted on Railway): accounts, saved routes and flights, and the data below.
- Sign in with Apple and Google Sign-In (optional; email and password also work). Resend sends the sign-up and password emails.
- aviationweather.gov (NOAA): METAR and TAF.
- Open-Meteo: wind, cloud and temperature forecast along the route.
- openAIP: airspace, airfields, reporting points.
- OpenStreetMap (tiles, and runway/taxiway data through Overpass) and a self-hosted Protomaps base map built from OpenStreetMap data.
- adsb.lol: nearby traffic from ADS-B (online only).
- The Swedish AIP (LFV): IFR points, radio navaids, obstacles and NOTAMs.
- Wikimedia Commons: aircraft photos, credited on each photo.
- Anthropic (Claude), server side only: when a pilot adds an aircraft model the app doesn't know, it can suggest that model's standard weight and balance values. These are clearly marked "AI-suggested" and the pilot must check them against the aircraft's handbook. No personal data is sent.
No payments, no in-app purchases, no advertising, no tracking.

5. REGIONAL DIFFERENCES
The app works the same everywhere. Weather, maps, airspace and traffic cover the world. Some extra data is Swedish only, because it comes from the Swedish AIP: IFR points, radio navaids, the Sweden Control frequencies by sector, NOTAMs and the link to file a flight plan with LFV. Elsewhere these are simply absent. Obstacles come from the Swedish AIP in Sweden and from openAIP (OpenStreetMap, unofficial) elsewhere. The app is not offered in China mainland.

6. REGULATED INDUSTRY / THIRD-PARTY MATERIAL
The app gives pilots information to plan and fly; it does not provide air navigation services and makes no claim to be certified equipment (stated in the app and before navigation mode starts). All third-party data is used under its published licence or terms with the required attribution, shown in the app: OpenStreetMap (ODbL), openAIP (CC BY-NC 4.0), Open-Meteo (CC BY 4.0), adsb.lol (ODbL), NOAA (US public domain), Wikimedia Commons photos (each photo's own licence), the Swedish AIP (LFV). There is no user-generated content shown to other users: a pilot's routes and flights are private to their account (a route can be shared only as a private link the pilot sends).

---

## Recording the screen (item 1)

On the iPhone: Settings → Control Center → add **Screen Recording**. Swipe down, tap record, and in
3 seconds do this, slowly (2–4 minutes in all):

1. Start the app from the home screen (it must begin with the launch).
2. Accept the safety notice; pick an aircraft; enter the pilot's weight and the fuel.
3. Enter a route (ESOW → ESSB); show the weather card and the map; open the map planner, tap the map once (airspace + add waypoint), Done.
4. Sign in: tap Sign in → Create an account (or sign in with the demo account), show it signed in.
5. Last step → Start navigation → accept → **Demo flight**; let it fly for 20–30 s; tap End flight → Close.
6. Profile → **Delete account** (with a throwaway account, not the demo one) → confirm.
7. Stop the recording; in App Store Connect attach it (App Review Information → Attachment).
