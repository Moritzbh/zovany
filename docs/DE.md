# Zovany lokal ausprobieren

Öffne nach dem Download die Datei docs/index.html. Beide Anzeigen erreichen einen ROAS von 4,0. Unter „See calculation“ siehst du, wie nach den variablen Kosten und Werbekosten einmal 450 Euro übrig bleiben und einmal 150 Euro fehlen. Die Beispieldaten sind fiktiv. Fixkosten sind nicht eingerechnet.

„Open CSV“ öffnet eine eigene Datei nach dem [Muster](../demo/example.csv). Prüfe die Vorschau und bestätige mit „Use this data“. Die Datei bleibt im Browser. Beim Neuladen erscheinen wieder die Beispieldaten.

Für die deutschsprachige Anwendung mit Datenbank starte im Projektordner `./start.sh`. Du brauchst Docker mit Compose v2, OpenSSL und eine Shell. Melde dich auf http://127.0.0.1:3194/login mit demo@example.test und dem angezeigten Kennwort an. Öffne „Profitabilität“, wähle „30 Tage“ und klicke „Alle aufklappen“. Beenden mit `./start.sh stop`.

Der [Rundgang](../public/zovany-rundgang.mp4) zeigt auch Funktionen der verbundenen Plattform. Im lokalen Demomodus sind externe Konten und Schreibzugriffe eingeschränkt. Nur für lokale Tests mit Beispieldaten. [Technische Anleitung](LOCAL.md).

Unter http://127.0.0.1:3194/Zovany.html läuft der Rechner für eigene CSV-Dateien auch auf deinem eigenen Server. Die Dateien werden im Browser ausgewertet. Für die lokale Demo sind KI-Zugriffe gesperrt.
