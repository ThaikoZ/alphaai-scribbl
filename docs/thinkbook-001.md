# Thinkbook 001: lepsze audio i rozpoznawanie mówców

Data: 2026-12-13. Status: tylko pomysły, nic nie wdrożone.

## Pytania

1. Czy audio może być nagrywane tak, jak przetwarza je Google Meet, a nie surowo z mojego komputera?
2. Czy da się nagrywać dwie ścieżki (moją i z karty), moją oczyścić z szumów i złączyć je według punktu startu?
3. Czy da się odczytywać z Meet, kto aktualnie mówi, żeby lepiej przypisać wypowiedzi do osób?

## 1. Audio „takie, jakie jest w Meet”

**Ścieżka rozmówców (karta) jest już przetworzona przez Meet.** Nagrywamy dokładnie to, co Meet odtwarza: głosy innych po redukcji szumów u nich i po kompresji Google. Nie ma czego poprawiać.

**Moja ścieżka to jedyny problem.** Meet nie odtwarza mi mojego głosu, więc z karty go nie dostaniemy. Opcje:

- **Przechwycić to, co Meet wysyła do innych.** Podpięcie pod połączenie WebRTC w kodzie strony Meet. Zaleta: dźwięk przetworzony przez Meet, milknie przy wyciszeniu. Wada: kruche, zależy od wewnętrznego kodu Meet, który Google zmienia bez ostrzeżenia. Nie jako podstawa.
- **Przetwarzać samemu w trakcie nagrania.** Przeglądarka już nakłada redukcję szumów i echa (`echoCancellation`, `noiseSuppression` w `offscreen.js`), więc mikrofon nie jest całkiem surowy. Można dołożyć RNNoise: mały, darmowy model do usuwania szumów, działa lokalnie w przeglądarce (WebAssembly w AudioWorklet). Wyraźnie lepszy od wbudowanego filtra.
- **Przetwarzać po nagraniu.** Najlepsza jakość, można też wyrównać głośność obu ścieżek. Wymaga zapisu w lepszej jakości niż MP3 i procesu po „Stop”, który chwilę trwa.

**Prosta rzecz na start:** wykrywać w Meet, czy mikrofon jest wyciszony, i wtedy zapisywać ciszę na mojej ścieżce. Teraz nagrywa się wszystko, nawet przy wyciszeniu.

## 2. Dwie ścieżki i synchronizacja

To już działa: obie ścieżki idą przez ten sam `AudioContext` i zapisują się jako stereo, lewy kanał to ja, prawy to reszta. Są zgrane co do próbki, więc nie trzeba ich łączyć według punktu startu.

Jeśli potrzebne będą dwa osobne pliki, można je zapisywać osobno. Synchronizacja zostaje, bo zegar jest wspólny.

## 3. Kto aktualnie mówi

Da się. Meet pokazuje na kafelkach, kto mówi (podświetlenie, ikonka fali). Można co ok. 200 ms zapisywać oś czasu, np. „12:03-12:41 Anna, 12:41-13:10 Piotr”.

Ryzyko: kod strony Meet ma zaszyfrowane nazwy elementów. Trzeba to sprawdzić na żywym spotkaniu i co jakiś czas poprawiać.

Wartość zależy od trybu:

- **Tryb napisów: zysk mały.** Meet sam podpisuje napisy imieniem i robi to dobrze, bo wie, z czyjego strumienia idzie dźwięk.
- **Tryb audio: zysk duży.** Przy transkrypcji z MP3 (np. Whisper) moja ścieżka to zawsze „Ty”, a ścieżkę rozmówców dopasowuje się do osi czasu z Meet. Każda wypowiedź dostaje imię, bez żadnego modelu AI do rozpoznawania mówców.

Ograniczenie: nie da się dostać osobnej ścieżki dla każdego uczestnika. Meet wysyła do przeglądarki tylko kilka najgłośniejszych głosów naraz, a nie po jednym strumieniu na osobę.

## Proponowana kolejność

1. **Cisza na mojej ścieżce, gdy jestem wyciszony w Meet.** Mało pracy, od razu widać efekt.
2. **Oś czasu mówców zapisywana w trybie audio** (obok MP3). Fundament pod dobry transkrypt z nagrania.
3. **RNNoise na mojej ścieżce w trakcie nagrania.** Prostsze niż przetwarzanie po nagraniu, zysk jakości podobny.
4. **Później:** transkrypcja z MP3, która łączy moją ścieżkę, ścieżkę rozmówców i oś czasu w gotowy transkrypt z imionami.

Przetwarzanie po nagraniu odkładamy na koniec: najcięższe, a RNNoise w trakcie da prawie to samo.

## Otwarte pytania

- Co jest najważniejsze z listy powyżej?
- Transkrypcja z audio lokalnie na komputerze czy przez zewnętrzną usługę?
- Ścieżki w jednym pliku stereo, czy dwa osobne pliki?
