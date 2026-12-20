# AlphaAi Scribbl

Rozszerzenie Chrome (Manifest V3) do Google Meet i Microsoft Teams (wersja webowa, `teams.cloud.microsoft`). Cel nadrzędny: **zdobyć pełny transkrypt spotkania**, żeby potem móc z nim zrobić cokolwiek (podsumowanie przez LLM, notatki, zadania, wyszukiwanie). Jedynym źródłem są napisy na żywo pokazywane przez Meet albo Teams. Nagrywanie audio (MP3, RNNoise, przechwytywanie WebRTC Meet) było zbudowane i świadomie usunięte w wersji 0.4.0: nie wracamy do niego bez wyraźnej decyzji. Rozważania są w `docs/thinkbook-001.md`.

Rozszerzenie jest publikowane w Chrome Web Store. Teksty wpisu, uzasadnienia uprawnień i zrzuty ekranu są w `docs/store/`, paczkę buduje polecenie z sekcji „Packaging” w `README.md`. Ikona to wariant J „Pętelki” z makiety „Ikona aplikacji: od nazwy Scribbl”.

## Cele

1. Transkrypt każdego spotkania z imionami mówiących i czasem wypowiedzi, zapisany lokalnie i łatwy do pobrania jako `.txt`.
2. Minimum klikania: pływający pasek na spotkaniu, jeden przycisk start/stop, podgląd transkryptu na żywo, dostęp do poprzednich transkryptów bez wychodzenia ze spotkania.
3. Wszystko zostaje lokalnie w przeglądarce. Żadnych serwerów, kont ani wysyłania danych na zewnątrz.

Poza zakresem (na teraz): nagrywanie audio, podsumowania AI, synchronizacja między urządzeniami. Dane mają być w formacie, który łatwo przekazać takim narzędziom później.

## Jak działa

- **Transkrypt z napisów Meet** (`meet.js` + `content.js`): po Start włącza napisy w Meet (przycisk CC na pasku Meet otwiera menu, skrypt klika w nim „Włącz napisy”; starszy wariant włącza od razu), co 500 ms czyta region napisów (`[role="region"]` z aria-label „Captions”/„Napisy”) i zapisuje wypowiedzi. Meet poprawia tekst w trakcie i obcina początek długich bloków, więc `merge()` skleja wersje po nakładaniu się tekstu. Linie lecą do background co 1 s i trafiają do IndexedDB. Język napisów Meet zapamiętuje sam (Ustawienia > Napisy w Meet).
- **Transkrypt z napisów Teams** (`teams.js`): napisy włącza ścieżka Więcej (`#callingButtons-showMoreBtn`) > Język i mowa (`#LanguageSpeechMenuControl-id`) > Pokaż napisy na żywo (`#closed-captions-button`); menu otwarte przez skrypt zamyka ponowny klik w Więcej. Napisy są w `[data-tid="closed-caption-renderer-wrapper"]`, każda wypowiedź to osobny element z `[data-tid="author"]` i `[data-tid="closed-caption-text"]`, tekst rośnie w miejscu. W rozmowie jest `#hangup-button`. Selektory opierają się na `id` i `data-tid`, więc nie zależą od języka interfejsu. Nazwa spotkania pochodzi z `document.title` (`Kalendarz | Nazwa | Microsoft Teams`). Ukrycie napisów czyści ich historię, a przejście do innej sekcji Teams (Chat, Kalendarz) w trakcie rozmowy usuwa widok rozmowy z DOM: w tym czasie nic się nie zapisuje, pasek się chowa, a sesja trwa dalej. Po powrocie do widoku rozmowy skrypt sam włącza napisy z powrotem.
- **Adaptery platform**: `meet.js` i `teams.js` definiują globalne `platform` (`name`, `meeting()`, `inCall()`, `reset()`, `blocks()`, `ensureCaptions()`), a wspólne `content.js` i `widget.js` korzystają tylko z niego.

## Struktura

| Plik | Rola |
|---|---|
| `manifest.json` | MV3, uprawnienia: storage, downloads; hosty: meet.google.com, teams.cloud.microsoft, teams.microsoft.com |
| `background.js` | Service worker: start/stop sesji, stan aktywnej sesji w `chrome.storage.session` (`active`), zapis linii transkryptu |
| `meet.js`, `teams.js` | Adaptery platform: znajdowanie napisów, włączanie ich, wykrywanie rozmowy |
| `content.js` | Wspólna pętla odczytu napisów i wysyłki do background |
| `widget.js` | Content script: po dołączeniu do rozmowy wstawia iframe z `panel.html`, obsługuje pozycję, przeciąganie i rozmiar |
| `panel.html`, `panel.js`, `panel.css` | Pływający pasek (tryb `widget`) i popup (tryb `popup`, `popup.html`): ten sam kod |
| `db.js` | IndexedDB `scribbl`: `sessions`, `lines` (wypowiedzi); magazyn `audio` zostaje w schemacie, ale `purgeAudio()` (wołane w `chrome.runtime.onInstalled`) czyści go i usuwa sesje bez `captions` |
| `ui.css`, `icons.js`, `fonts/` | Tokeny i komponenty design systemu, ikony, font Inter Tight |

## Model danych

- `sessions`: `{ id, title, meetCode, startedAt, endedAt, captions }`. Panel pokazuje tylko sesje z `captions`; stare sesje audio z wcześniejszych wersji są ukryte. Domyślny tytuł: `Meet RRRR-MM-DD GG:MM (kod-spotkania)` albo `Teams RRRR-MM-DD GG:MM (nazwa spotkania)`; dla Teams `meetCode` trzyma nazwę spotkania.
- `lines`: `{ sessionId, id, speaker, text, at }`, gdzie `at` to ms od początku sesji.

Ustawienia: `chrome.storage.local.settings` `{ autoDownload, folder }`, zapisywane od razu po zmianie. Widok ustawień otwiera się ikoną w nagłówku okienka Transkrypty.

Podgląd transkryptu (wariant A z makiety „Katalog A · Podmenu obok”): klik w wiersz listy otwiera podmenu obok listy, na wysokości wiersza (w popupie pod listą). Zawiera edytowalną nazwę, datę, czas, liczbę słów, mówców z udziałem w słowach, cały tekst, przycisk „Przytrzymaj” do usuwania, „Kopiuj tekst”, „Pobierz TXT”. Ponowny klik w wiersz, krzyżyk albo Esc zamyka podgląd. Wiersz po najechaniu pokazuje szybkie akcje: pobierz TXT i usuń. Usuwanie w obu miejscach działa przez przytrzymanie przez 1 s (makieta „B · Usuwanie transkryptów”, wariant B): rośnie czerwony pierścień albo wypełnienie, puszczenie wcześniej anuluje, krótki klik pokazuje podpowiedź „Przytrzymaj, aby usunąć”. Z klawiatury przytrzymanie Spacji albo Enter.

Eksport transkryptu: `[MM:SS] Mówca: tekst`, jedna wypowiedź w linii, tytuł na górze.

## Ograniczenia, o których trzeba pamiętać

- **DOM Meet i Teams się zmienia.** W Meet selektory napisów i wykrywanie „w rozmowie” (`IN_CALL` w `meet.js`) opierają się na aria-label w EN i PL, w Teams na `id` i `data-tid` (`teams.js`). Po zmianach w serwisie to pierwsze miejsce do sprawdzenia.
- **Bez zdalnych skryptów** (CSP MV3): żadnych CDN, Tailwind CDN odpada. Zależności trzymamy lokalnie (`fonts/`), każda z plikiem licencji obok.
- Rozszerzenie testowane głównie przez wczytanie z folderu w Chrome lub Dia (`chrome://extensions`, tryb dewelopera, „Load unpacked”).

## Design

Styl z design systemu **Codepark** (artefakt „Codepark”, typ Design System): czarno-biało, Inter Tight, przyciski jako pastylki, kolor tylko jako sygnał (`--danger` czerwony: znak nagrywania w przycisku oraz usuwanie i błędy; czerwona kropka „Na żywo” na liście i w okienku transkryptu). Tokeny są w `ui.css`.

Zatwierdzony UX paska to **wariant B** z makiety „Scribbl: plan UX pływającego paska”: pasek jako pełna pastylka z okrągłymi przyciskami w kolejności: uchwyt, folder transkryptów (licznik `+N` nowych, `unseen` w `chrome.storage.local`), dymek transkryptu, na końcu okrągły przycisk nagrywania (makieta „B · Fala dźwięku”). Przycisk: czerwona kropka przed startem; w trakcie czerwone słupki fali, płaskie w ciszy i ruchome, gdy w ostatnich 3 s przyszły napisy (panel słucha wiadomości `caption-lines`); po najechaniu kwadracik stopu; po zatrzymaniu ptaszek przez 5 s. Czasu nagrania pasek nie pokazuje. Okienka transkryptu na żywo (z awatarami z inicjałami) i listy transkryptów wysuwają się pod paskiem. Okienka mają wygląd z makiety „B · Okienka zaokrąglone”: promień 26 px jak pasek, wiersze listy i karty ustawień jako kapsułki, pole tekstowe jako pastylka, stopka „Na żywo” jako szara pastylka z czerwoną kropką. Pasek ma być prosty: nowe funkcje dodajemy do okienek albo popupu, nie jako kolejne przyciski na pasku.

## Konwencje

- Czysty JavaScript (moduły ES), bez bundlera i kroku budowania.
- Bez komentarzy w kodzie, bez em dash, teksty UI po polsku, w trybie rozkazującym, przycisk mówi, co się stanie.
- Tekst z napisów zawsze przez `esc()` przed wstawieniem do HTML: panel ma dostęp do API rozszerzenia.
- Commity w Conventional Commits.

## Weryfikacja zmian

- Składnia: skopiuj pliki `.js` jako `.mjs` i uruchom `node --check`.
- Pasek nie może się przesuwać przy otwieraniu okienek: `#root` jest przyklejony do rogu ramki (klasy `up`/`right`), a `widget.js` liczy pozycję ramki od tego samego rogu. Przycisk nagrywania ma stałe 40 px, więc pasek nie zmienia szerokości między stanami.
- Wygląd panelu: serwer HTTP z kopią plików, stub `window.chrome`, przykładowe dane w IndexedDB i zrzuty przez `playwright-core` z Chromium z cache Playwrighta (`~/Library/Caches/ms-playwright`).
- Na koniec zawsze prawdziwe spotkanie w Meet i w Teams (w Teams wystarczy Kalendarz > Spotkaj się teraz): start, sprawdzenie, czy napisy włączyły się same, kilka wypowiedzi, stop, pobranie TXT.
