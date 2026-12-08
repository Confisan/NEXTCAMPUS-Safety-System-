# SafeLink · Campus Out (BITM LoRa Smart Student Safety & Digital Leave System)

An offline-first web dashboard for **Ballari Institute of Technology & Management (BITM)** combining:

1. **Live Safety (LoRa SOS)**
   - **2D & 3D Isometric SVG Campus Map** (works 100% offline with zero external map tile servers).
   - **Simulate SOS** and **Simulate no-GPS SOS** controls (all demo data clearly labelled `SIMULATED`).
   - Pulsing red SOS banner & map beacon, turning amber when **Acknowledged**, with confirmation before **Resolve**.
   - Offline **pure-JS QR code** encoding `geo:lat,lon` for phone map apps, or `"Location unavailable"` with suppressed marker/QR when GPS has no fix.
   - Duplicate SOS counting per student and **Campus Centre calibration** (`Set campus centre` or `Use my location`).

2. **Campus Out (Digital Leave Management)**
   - Student leave request form synced with the Students registry.
   - Warden Desk with remarks and **Approve / Reject** actions.
   - Random **token-only QR pass** (no student PII encoded in the QR).
   - Gate Check verification (`APPROVED`, `INVALID`, `EXPIRED`, `ALREADY USED`, `REJECTED`) with `Verify exit`, `Verify return`, and `Force expire`.

3. **Students Registry**
   - 10 preloaded students (`STU001`–`STU010`, Pico IDs `PICO-001`–`PICO-010`) including `Sanjana B (23ECE056)`.
   - Search, add, and edit students with duplicate roll number blocking.

## Running Locally

Open `index.html` directly in any modern browser, or serve the folder locally:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
