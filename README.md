# Weather Alert – έρχεται βροχή προς το σπίτι μου;

Self-hosted εφαρμογή που κάθε 15 λεπτά ρωτά πέντε μετεωρολογικά μοντέλα αν θα βρέξει στην τοποθεσία που έχεις
ορίσει (π.χ. Νέος Κόσμος) και σε ειδοποιεί (push στο κινητό ή email) όταν συμφωνούν τουλάχιστον δύο. Κοιτά και
τους μετεωρολογικούς σταθμούς γύρω σου, και κάθε μία ώρα «σαρώνει» ακτίνα 100 km γύρω από την Αθήνα για τον χάρτη βροχής.
Χτισμένη πάνω στο ίδιο σκελετό με το [Bill Split](../bill-split): ίδιο login (email & κωδικός ή
Cloudflare Access), React PWA, Node API, PostgreSQL, docker compose για Raspberry Pi.

## Λειτουργίες

- **Λογαριασμοί** όπως στο Bill Split: εγγραφή / σύνδεση με email & κωδικό, «ξέχασα τον κωδικό»,
  προαιρετικά single sign-on μέσω Cloudflare Access. Κάθε λογαριασμός παρακολουθεί τη δική του τοποθεσία.
- **Σάρωση ανά ώρα** (ρυθμιζόμενο): ένα πλέγμα ~140 σημείων (ανά 15 km) μέσα σε ακτίνα 100 km από το κέντρο.
  Για κάθε σημείο διαβάζεται η τρέχουσα βροχόπτωση (mm/h) και ο άνεμος των 850 hPa, που είναι αυτός που
  «κουβαλάει» τα κύτταρα βροχής.
- **Απόφαση με ψήφο μοντέλων**, κάθε 15 λεπτά για κάθε σπίτι: ECMWF, ICON-EU, UK Met Office, ARPEGE και GFS. Βροχή
  αναμένεται όταν τουλάχιστον δύο δείχνουν ≥ 0,1 mm την ίδια ώρα (`api/src/lib/outlook.ts`, με tests).
- **Σταθμοί αεροδρομίων** (METAR: Ελευσίνα, Ελ. Βενιζέλος): πραγματικές παρατηρήσεις. Δείχνουν αν βρέχει ήδη κοντά
  και κρίνουν εκ των υστέρων αν η προειδοποίηση βγήκε σωστή.
- **Βροχόμετρα γειτονιάς** (Netatmo, προαιρετικά): οι ιδιωτικοί σταθμοί ως 5 km από το σπίτι ψηφίζουν κι αυτοί. «Βρέχει»
  όταν γράφουν τώρα τουλάχιστον 2 και έχει βραχεί το 1/3 τους την τελευταία ώρα. Όσα γράφουν πολύ περισσότερο από τους
  γείτονές τους αγνοούνται ως χαλασμένα (`api/src/lib/gauges.ts`). Αποθηκεύεται μόνο το σύνολο, όχι οι ξένοι σταθμοί.
  Στον χάρτη φαίνονται ένα-ένα με το «Κοντά μου».
- **Βροχόμετρα OpenHI** στη Μάνδρα (3 σταθμοί, καθυστέρηση ~30΄): δείχνουν βροχή στα δυτικά.
- **Πέντε καταστάσεις**: Βρέχει τώρα · Έρχεται βροχή · Πιθανή βροχή (μόνο ένα μοντέλο) · Βροχή στην περιοχή αλλά
  όχι προς εσάς · Καθαρά.
- **Μία ειδοποίηση ανά βροχή**, όχι σε κάθε αλλαγή της εκτίμησης, και (προαιρετικά) μία όταν τελειώσει. Ό,τι
  κρατήθηκε στις ώρες ησυχίας ή δεν στάλθηκε λόγω σφάλματος στέλνεται μόλις γίνει, αν ισχύει ακόμη.
- **Dashboard**: κατάσταση, χάρτης της περιοχής σάρωσης (σημεία βροχής, ένταση, βέλη πορείας, το σπίτι σου με την
  ακτίνα ειδοποίησης), λίστα κυττάρων βροχής, γράφημα πρόγνωσης, «Σάρωση τώρα».
- **Ιστορικό** ειδοποιήσεων και σαρώσεων, με το πόσες προειδοποιήσεις επιβεβαιώθηκαν από σταθμό. **Mobile-first UI** στα ελληνικά, light/dark mode, PWA.

## Πηγές δεδομένων

| Provider | Τι δίνει | Κλειδί |
|---|---|---|
| **Open-Meteo** (προεπιλογή) | Τρέχουσα βροχόπτωση ανά 15΄ και άνεμος 850 hPa για όλο το πλέγμα με **μία** κλήση, πρόγνωση σημείου, geocoding | Όχι (δωρεάν για μη εμπορική χρήση) |
| **OpenWeatherMap** (`WEATHER_PROVIDER=openweathermap`) | «Current weather» ανά σημείο, που συνδυάζει μετεωρολογικούς σταθμούς με μοντέλο. Μόνο επιφανειακός άνεμος, άρα πιο χοντρική εκτίμηση πορείας | `OWM_API_KEY` (δωρεάν plan: 60 κλήσεις/λεπτό) |

Ο πίνακας αφορά το πλέγμα του χάρτη. Για την απόφαση χρησιμοποιούνται πάντα τα μοντέλα του Open-Meteo και οι METAR του
[aviationweather.gov](https://aviationweather.gov/data/api/) (δωρεάν, χωρίς κλειδί). Οι υπόλοιποι σταθμοί έρχονται από το
[OpenHI](https://openhi.net) (χωρίς κλειδί) και το [Netatmo](https://dev.netatmo.com) (δωρεάν, με δική σου εφαρμογή).

Προσοχή στις μονάδες: το `current.precipitation` του Open-Meteo είναι mm ανά `interval` (15 λεπτά), όχι mm/h
(`api/src/lib/units.ts`).

Δοκιμάστηκαν και δεν χρησιμοποιούνται: το ραντάρ του RainViewer (στις 23/12/2026 δεν έδειχνε τίποτα στην Αττική ενώ ο
σταθμός της Ελευσίνας κατέγραφε βροχή) και οι σταθμοί του meteo.gr (αρνούνται αυτόματες κλήσεις).

Σημείωση: και οι δύο πηγές δίνουν τιμές μοντέλου στις οποίες έχουν αφομοιωθεί οι μετρήσεις των σταθμών, όχι
«ωμές» μετρήσεις από τον κάθε σταθμό (το ΕΑΑ/meteo.gr δεν έχει δημόσιο API). Η διεπαφή
`ObservationProvider` (`api/src/weather/provider.ts`) είναι ένα function: αν βρεθεί άλλη πηγή, μπαίνει εκεί.

## Αρχιτεκτονική

```
web/   React + Vite + TypeScript (PWA με δικό της service worker για push), σερβίρεται από nginx που κάνει reverse proxy το /api
api/   Node 22 + Express 5 + TypeScript, JWT auth, bcrypt, zod, web-push, scheduler σάρωσης
db     PostgreSQL 16 (schema δημιουργείται αυτόματα στην εκκίνηση του api)
```

Όλα τα images είναι multi-arch (amd64 / arm64 / armv7) χωρίς native dependencies, οπότε χτίζουν στο Raspberry Pi.

## Γρήγορη εκκίνηση (τοπικά ή σε Raspberry Pi)

Προαπαιτούμενα: Docker + Docker Compose.

```bash
cd weather-alert
cp .env.example .env
# Άλλαξε τουλάχιστον το JWT_SECRET (π.χ. openssl rand -hex 32) και το APP_URL
docker compose up -d --build
```

Άνοιξε `http://<ip-του-server>:8081` (η θύρα 8081 ώστε να συνυπάρχει με το Bill Split στην 8080), φτιάξε
λογαριασμό, πήγαινε **Ρυθμίσεις** → διάλεξε την τοποθεσία σου (αναζήτηση, «η θέση μου» ή συντεταγμένες) →
**Ενεργοποίηση** push σε αυτή τη συσκευή → **Δοκιμή**. Στο κινητό πρώτα «Προσθήκη στην αρχική οθόνη»
(στο iPhone είναι υποχρεωτικό για push, iOS 16.4+), μετά άνοιγμα από εκεί και ενεργοποίηση.

Η πρώτη σάρωση γίνεται 5 δευτερόλεπτα μετά την εκκίνηση και μετά κάθε `SCAN_INTERVAL_MIN` λεπτά.

### Μεταβλητές `.env`

| Μεταβλητή | Περιγραφή |
|---|---|
| `WEB_PORT` | Θύρα της εφαρμογής (default 8081) |
| `APP_URL` | Δημόσιο URL (σύνδεσμοι επαναφοράς κωδικού, μόνο επιτρεπτό CORS origin) |
| `JWT_SECRET` | Μυστικό υπογραφής των tokens σύνδεσης. **Άλλαξέ το.** |
| `DISPLAY_TZ` | Ζώνη ώρας για τα κείμενα των ειδοποιήσεων (default `Europe/Athens`) |
| `WEATHER_PROVIDER` / `OWM_API_KEY` | `open-meteo` (default) ή `openweathermap` + κλειδί |
| `SCAN_CENTER_LAT` / `SCAN_CENTER_LON` / `SCAN_RADIUS_KM` | Κέντρο και ακτίνα της περιοχής (default Αθήνα, 100 km) |
| `SCAN_GRID_KM` | Απόσταση σημείων του πλέγματος (15 km ≈ 140 σημεία, 10 km ≈ 315) |
| `SCAN_DENSE_KM` / `SCAN_DENSE_SPLIT` | Πυκνότερο πλέγμα γύρω από την τοποθεσία κάθε χρήστη: τα τετράγωνα ως 25 km από αυτήν σπάνε σε 3×3 των 5 km (default, ≈ +70 σημεία ανά τοποθεσία μακριά από τις άλλες). `0` = όχι |
| `SCAN_INTERVAL_MIN` | Κάθε πόσο γίνεται σάρωση του πλέγματος, δηλαδή του χάρτη (default 60) |
| `CHECK_INTERVAL_MIN` | Κάθε πόσο ελέγχεται κάθε σπίτι για ειδοποίηση (default 15, τουλάχιστον 5) |
| `RAIN_MIN_MODELS` / `RAIN_HOUR_MM` | Πόσα μοντέλα πρέπει να συμφωνούν (default 2) και από πόσα mm την ώρα (default 0.1) |
| `RAIN_MODELS` | Ποια μοντέλα ψηφίζουν (ονόματα Open-Meteo, με κόμμα). Κενό = τα πέντε παραπάνω |
| `STATIONS` | Όλοι οι σταθμοί (αεροδρόμια, OpenHI, Netatmo): `on` (default) ή `off` |
| `NETATMO_CLIENT_ID` / `NETATMO_CLIENT_SECRET` / `NETATMO_REFRESH_TOKEN` | Βροχόμετρα γειτονιάς. Από το [dev.netatmo.com/apps](https://dev.netatmo.com/apps): νέα εφαρμογή και Token generator με `read_station`. Κενά = δεν χρησιμοποιούνται. Το token του `.env` είναι μόνο το πρώτο, τα νεότερα μένουν στη βάση. Κάθε εγκατάσταση θέλει δικό της |
| `RAIN_MIN_RATE` | mm/h από τα οποία ένα σημείο μετράει ως «βρέχει» (default 0.2) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Κλειδιά Web Push. Κενά = δημιουργούνται μία φορά και μένουν στη βάση |
| `COMPOSE_PROFILES` / `TUNNEL_TOKEN` | `internet` + token του Cloudflare Tunnel για πρόσβαση από το Internet |
| `SMTP_*` | Προαιρετικά, για ειδοποιήσεις email και «ξέχασα τον κωδικό» |

Οι ρυθμίσεις **ανά χρήστη** (τοποθεσία, ακτίνα ειδοποίησης 1–50 km, ορίζοντας 30΄–6 ώρες, κανάλια, ώρες
ησυχίας) γίνονται μέσα από την εφαρμογή.

### Χρήσιμες εντολές

```bash
docker compose logs -f api                 # σαρώσεις, αξιολογήσεις, ειδοποιήσεις (JSON ανά γραμμή)
docker compose logs --no-log-prefix api | jq -c 'select(.msg=="scan done" or .msg=="alert")'
docker compose exec db pg_dump -U weather weather > backup.sql
docker compose down                        # στοπ (τα δεδομένα μένουν στο volume pgdata)
```

Το αυτόματο ημερήσιο backup από το Pi στον υπολογιστή το κάνει το `scripts/backup-pi.ps1` του repo
`homelab-notes`, με την εντολή `ssh weather-pi backup`.

Χαρακτηριστικές γραμμές: `scan done` (πόσα σημεία, πόσα με βροχή, μέγιστη ένταση, χρόνος), `alert`
(σε ποιον, ποια κατάσταση, ETA, πόσα μοντέλα συμφωνούν, push/email/suppressed), `evaluated` (σε `LOG_LEVEL=debug`).

## Πώς αποφασίζει ότι «έρχεται»

1. Κάθε 15 λεπτά διαβάζεται για κάθε σπίτι η ωριαία βροχή από πέντε μοντέλα. Αν τουλάχιστον δύο δείχνουν ≥ 0,1 mm
   στην ίδια ώρα, μέσα στον ορίζοντα του χρήστη → «Έρχεται βροχή». Αν μόνο ένα → «Πιθανή βροχή».
2. «Βρέχει τώρα» = βρέχει στο σημείο και συμφωνούν τα μοντέλα, ή το καταγράφει σταθμός ως 10 km από το σπίτι,
   ή συμφωνούν τα βροχόμετρα της γειτονιάς.
3. Η πρώτη ένδειξη ανοίγει ένα «επεισόδιο» (`api/src/lib/episode.ts`) και στέλνει μία ειδοποίηση. Το επεισόδιο κλείνει
   όταν δεν αναμένεται βροχή για 90 λεπτά. Σε μεγάλο επεισόδιο, αν η βροχή δυναμώσει 3 ώρες μετά την τελευταία
   ειδοποίηση, στέλνεται άλλη μία.
4. Αν δεν απαντήσουν τα μοντέλα, αποφασίζει η απλή πρόγνωση του σημείου. Αν δεν απαντήσει τίποτα, δεν αλλάζει τίποτα.
5. Το πλέγμα (100 km ανά 15 km, και ανά 5 km γύρω από κάθε σπίτι) δείχνει στον χάρτη πού βρέχει και προς τα πού
   φυσά (`api/src/lib/approach.ts`). Δεν στέλνει ειδοποιήσεις: μια ευθεία με τον άνεμο είναι πιο πρόχειρη πρόβλεψη από
   τα ίδια δεδομένα.

**Πόσο πετυχαίνει.** Αναπαραγωγή για 8/11–22/12/2026 με σπίτι το κάθε αεροδρόμιο, σε σύγκριση με τις METAR του:

| Σημείο | Βροχές με έγκαιρη προειδοποίηση | Προειδοποιήσεις | Ψευδείς |
|---|---|---|---|
| Ελ. Βενιζέλος | 15 από 22 | 13 | 6 |
| Ελευσίνα | 14 από 18 | 15 | 5 |

Μία προειδοποίηση μπορεί να καλύπτει πολλές διαδοχικές βροχές. Το δείγμα είναι μικρό και τα ιστορικά δεδομένα έχουν λίγο
πιο φρέσκες προγνώσεις από τις ζωντανές, άρα στην πράξη ίσως είναι λίγο χειρότερα. Με `RAIN_MIN_MODELS=3` οι ψευδείς
μειώνονται, αλλά χάνονται περισσότερες βροχές. Τοπικές μπόρες λίγων λεπτών μπορεί να μην τις δει κανένα μοντέλο.

## Αυτόματο deploy στο Raspberry Pi

Ίδια λογική με το Bill Split, με ξεχωριστό χρήστη `weather` στο Pi (για να μην πειράξει το κλειδί του Bill Split)
και SSH alias `weather-pi`:

```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\weather_deploy -C weather-deploy
# στο ~/.ssh/config:
#   Host weather-pi
#       HostName ninblack-pi.local
#       User weather
#       IdentityFile ~/.ssh/weather_deploy
#       IdentitiesOnly yes
scp scripts\pi-setup-deploy.sh $HOME\.ssh\weather_deploy.pub <user>@ninblack-pi.local:~/
ssh -t <user>@ninblack-pi.local "sudo sh ~/pi-setup-deploy.sh ~/weather_deploy.pub"
.\scripts\deploy.ps1          # ανεβάζει το τελευταίο commit (χρειάζεται git repo)
ssh weather-pi status / logs api / restart
```

Το `.env` στο Pi (`/home/weather/weather-alert/.env`) δεν αλλάζει ποτέ από το deploy.

## Πρόσβαση από το Internet (Cloudflare Tunnel + Access)

Όπως στο Bill Split: δικό του tunnel `weather-alert` με public hostname `weather.ninblack.com → http://web:80`,
το CNAME, και μια Access application `Weather Alert` με policy emails. Όλα αυτά τα στήνει το script με ένα
API token (scopes: `Cloudflare Tunnel: Edit`, `Access: Apps and Policies: Edit`, `DNS: Edit` στη ζώνη):

```powershell
$env:CLOUDFLARE_API_TOKEN = "..."
node scripts/cloudflare-setup.mjs --hostname weather.ninblack.com --copy-emails-from <id της Access app του Bill Split>
# ή --emails a@example.com,b@example.com
```

Γράφει `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` στο `cloudflare-access.env` (ώστε το login να γίνεται αυτόματα από το
Access) και τυπώνει το `TUNNEL_TOKEN`. Στο `.env` του **Pi** μπαίνουν: `APP_URL=https://weather.ninblack.com`,
`COMPOSE_PROFILES=internet`, `TUNNEL_TOKEN=…`, και μετά `scripts/deploy.ps1`. Τα push notifications θέλουν
HTTPS, άρα από το Internet δουλεύουν μέσω του tunnel· στο τοπικό δίκτυο δουλεύουν μόνο σε `http://localhost`.

**Όταν λήγει το Access session (κάθε 30 μέρες, ανά συσκευή).** Το Cloudflare απαντά τότε στα requests του
`/api` με redirect στη σελίδα login του, το οποίο το `fetch` δεν μπορεί να ακολουθήσει. Και επειδή το PWA φορτώνεται
από την cache του service worker, η σελίδα login δεν θα εμφανιζόταν ποτέ μόνη της. Γι' αυτό:

- Το `web/src/api.ts` καλεί το API με `redirect: 'manual'`, αφού το API δεν κάνει ποτέ redirect. Όταν δει redirect ή
  401 του Access, η εφαρμογή δείχνει την οθόνη «Σύνδεση» με κουμπί «Σύνδεση».
- Το κουμπί ανοίγει το `/api/auth/access/return?to=<σελίδα>`. Εκεί το Access ζητά email και κωδικό, και μετά το API
  γυρίζει τον browser στη σελίδα όπου ήταν (μόνο σε path του ίδιου site, όχι στο `/api`).
- Ο service worker δεν απαντά ποτέ από την cache σε navigations του `/api/` και του `/cdn-cgi/`. Στο
  `/cdn-cgi/access/authorized` το Access γράφει το cookie του μετά το login, και στο `/cdn-cgi/access/logout` κλείνει
  το session. Με απάντηση από την cache δεν θα γινόταν κανένα από τα δύο.
- Όταν λήγει το token της εφαρμογής (`JWT_EXPIRES_IN`, 30 μέρες), ένας χρήστης που μπήκε μέσω Access παίρνει νέο από
  το `/api/auth/access` και το request ξαναστέλνεται, χωρίς φόρμα login.

**Το Access καλύπτει μόνο το `/api`.** Η Access application έχει διεύθυνση `<hostname>/api`, όχι όλο το hostname
(`scripts/cloudflare-api-only.mjs` στο repo του Bill Split, για όλα τα apps). Η εφαρμογή (HTML, JS, CSS, εικονίδια,
`/sw.js`) φορτώνει χωρίς login, και είναι τα ίδια αρχεία με το δημόσιο repo. Όλα τα δεδομένα έρχονται από το `/api`,
που μένει πίσω από το Access. Έτσι ο service worker ενημερώνεται πάντα, ακόμα κι όταν έχει λήξει το Access session.
Αλλιώς μια συσκευή με παλιά έκδοση, που το session της έληξε, θα έμενε για πάντα σε αυτήν. Την πρώτη φορά, ή μετά από
λήξη, η εφαρμογή δείχνει την οθόνη «Σύνδεση» και το κουμπί της περνά από τη σελίδα login του Access.

## Ανάπτυξη (χωρίς docker)

```bash
docker compose up -d db                       # μόνο η βάση
cd api && npm install && npm run dev          # http://localhost:4000
cd web && npm install && npm run dev          # http://localhost:5173, proxy του /api στο 4000
cd api && npm test                            # tests γεωμετρίας και πορείας
```

## API (σύνοψη)

| Method | Path | Περιγραφή |
|---|---|---|
| POST | `/api/auth/signup` · `/login` · `/access` · `/forgot` · `/reset` | Λογαριασμός |
| GET/PATCH | `/api/auth/me` | Προφίλ |
| GET/PUT | `/api/settings` | Τοποθεσία, ακτίνα, ορίζοντας, κανάλια, ώρες ησυχίας |
| GET | `/api/settings/geocode?q=` | Αναζήτηση τοποθεσίας |
| GET | `/api/push/key` · `/api/push/devices` | Δημόσιο κλειδί VAPID, συσκευές |
| POST/DELETE | `/api/push/subscribe` | Εγγραφή / διαγραφή συσκευής |
| POST | `/api/push/test` | Δοκιμαστική ειδοποίηση |
| GET | `/api/status` | Τελευταία σάρωση + αξιολόγηση για τον χρήστη + πρόγνωση σημείου |
| POST | `/api/scan` | Σάρωση τώρα (το πολύ μία ανά 3 λεπτά) |
| GET | `/api/alerts?limit=` · `/api/scans?limit=` | Ιστορικό |

Όλα τα endpoints εκτός των auth απαιτούν header `Authorization: Bearer <token>`.
