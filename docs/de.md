# QNAP QVR Pro

Bringt die Kameras von **QNAP QVR Pro** (und QVR Elite), der
Videoüberwachungs-App der QNAP-NAS, **lokal** in Gladys: eine Gladys-Kamera pro
QVR-Pro-Kamera mit ihrem Bild, ob QVR Pro sie aufnimmt, einem Schalter für die
manuelle Aufnahme und einem Alarm, wenn QVR Pro eine Kamera verliert. Kein
Cloud-Konto, nichts verlässt dein Netzwerk.

> **Developed without the hardware: feedback welcome.** Diese Integration wurde
> nach der QVR-Pro-API geschrieben, wie die freie Bibliothek pyqvrpro (von Home
> Assistant genutzt) sie spricht, mit ihren aufgezeichneten Antworten, und gegen
> ein simuliertes QVR Pro getestet, ohne QNAP-NAS zur Hand. Wenn etwas nicht wie
> beschrieben funktioniert, eröffne ein Issue auf
> [github.com/guim31/gladys-qvr-pro/issues](https://github.com/guim31/gladys-qvr-pro/issues).

Diese Integration ist nicht mit QNAP verbunden. QNAP und QVR Pro sind Marken von
QNAP Systems, Inc.

## Was du brauchst

- Ein QNAP-NAS mit **QVR Pro** oder **QVR Elite**, von Gladys in deinem Netzwerk
  erreichbar.
- Einen **Benutzer für Gladys** in QVR Pro, mit Rechten auf die Kameras
  (Live-Ansicht und Aufnahme, wenn du eine aus Gladys starten willst). Sein
  Konto darf keine Zwei-Schritt-Verifizierung nutzen: Die Integration kann
  keinen Code eingeben.
- Gladys 5.1 oder neuer.

## Einrichtung

### Einstellungen

- **Adresse des NAS**: seine IP-Adresse oder sein Name, z. B. `192.168.1.20`.
  Eine vollständige Adresse wie `https://192.168.1.20:443` geht auch: Schema und Port dieser Adresse haben Vorrang vor den beiden folgenden Einstellungen.
- **Port**: der Port der Weboberfläche des NAS, standardmäßig 8080 (mit HTTPS
  443 oder 8081, je nach deinen Einstellungen).
- **HTTPS verwenden**: empfohlen, ohne HTTPS wird das Passwort nur kodiert
  (base64) übertragen, nicht verschlüsselt. Das selbstsignierte Zertifikat, das
  das NAS standardmäßig nutzt, wird akzeptiert.
- **Benutzername** und **Passwort**: der für Gladys angelegte Benutzer.
- **Zu importierende Kameras**: Kanalnummern, wie QVR Pro sie zeigt, z. B.
  `1, 3, 5-8`. Leer: alle Kameras.
- **Bildaktualisierung**: wie oft das Bild jeder in Gladys hinzugefügten Kamera
  gesendet wird (10 s bis 15 min, oder „Nur auf Anfrage“: nur wenn Gladys, das
  Widget oder eine Szene danach fragt).
- **Sprache der Namen**: die Namen der Funktionen beim Hinzufügen einer Kamera
  (Bild, Aufnahme).

Öffne dann den Tab **Entdecken** der Integration: ein Gerät pro Kamera.

### Konfigurationsaktionen

- **Verbindung prüfen**: meldet sich erneut bei QVR Pro an, auch nach einem
  abgelehnten Passwort, und listet die importierten Kameras, online und Aufnahme.
  Die Integration versucht ein abgelehntes Passwort nie von selbst erneut: QTS
  sperrt eine Adresse nach einigen Fehlversuchen. Korrigiere das Passwort und
  speichere, oder nutze diese Schaltfläche.

## Die Geräte

Jede Kamera von QVR Pro wird eine Gladys-Kamera, benannt wie in QVR Pro, mit:

- **Bild**: das Kamerabild, gezeigt von der Kamerabox des Dashboards und
  gesendet von Szenen und Nachrichten. QVR Pro sendet ein Bild in voller Größe;
  ist es größer als die 150 KB, die Gladys annimmt, verkleinert die Integration
  es.
- **Aufnahme**: ob QVR Pro diese Kamera gerade aufnimmt (jede Aufnahme: Zeitplan,
  Alarm oder manuell). Schalte sie ein, um eine **manuelle Aufnahme** in QVR Pro
  zu starten, aus, um sie zu stoppen. Ausschalten beendet nur eine manuelle
  Aufnahme: Ein Aufnahmezeitplan von QVR Pro läuft weiter, und der Zustand bleibt
  dann an.
- **Online**: Ob QVR Pro die Kamera erreicht, zeigt das Abzeichen des Geräts
  (lokal oder nicht erreichbar) und der Auslöser „QVR Pro: Kamera offline“, keine
  Funktion.

## Dashboard

Das Widget **QVR-Pro-Kamera** zeigt für die in seinen Einstellungen gewählte
Kamera das Bild und seine Uhrzeit, die Zustände Aufnahme und Online, eine
Schaltfläche zum Starten oder Stoppen der manuellen Aufnahme und eine
Schaltfläche „Neues Bild“. Jede Schaltfläche lässt sich per Einstellung
ausblenden (**Aufnahme-Schaltfläche zeigen**, **Schaltfläche „Neues Bild“
zeigen**).

## Szenen

### Auslöser

- **QVR Pro: Kamera offline**: QVR Pro verliert eine Kamera, oder QVR Pro selbst
  antwortet nicht mehr (zwei Kameralisten nacheinander verpasst, etwa eine
  Minute). Filter auf eine Kamera, oder leer für alle. Variable: der Kameraname.

### Aktionen

- **QVR Pro: eine Weile aufnehmen**: startet eine manuelle Aufnahme einer
  Kamera, die nach der gewählten Zeit (1 Minute bis 1 Stunde) von selbst endet.
  Das Ende wird auf dem Datenträger der Integration gespeichert: Ein Neustart
  dazwischen stoppt sie trotzdem.
- **QVR Pro: Bild aktualisieren**: sendet sofort ein neues Bild der Kamera an
  Gladys, damit ein folgendes „Kamerabild senden“ diesen Moment zeigt.

Um eine Aufnahme ohne Zeitlimit zu starten oder zu stoppen, nutze „Ein Gerät
steuern“ auf der Funktion Aufnahme.

### Szenen-Ideen

- Der Alarm geht los: **QVR Pro: eine Weile aufnehmen** (10 Minuten) auf allen
  Außenkameras, dann eine Nachricht mit dem Bild.
- Es klingelt: **QVR Pro: Bild aktualisieren** auf der Türkamera, dann
  „Kamerabild senden“.
- **QVR Pro: Kamera offline**: eine Benachrichtigung, die Kamera ist vielleicht
  ausgesteckt oder verdeckt.

## Aktualisierung und Grenzen

Die Kameraliste (Namen, online, Aufnahme) wird alle 30 Sekunden gelesen; ein
Befehl wird 5 Sekunden später erneut geprüft. Die Bilder folgen der
**Bildaktualisierung**, höchstens eines alle 5 Sekunden pro Kamera. Alles bleibt
in deinem Netzwerk: QVR Pro hat kein Kontingent für lokale Anfragen, aber jede
Anmeldung schreibt eine Zeile ins Verbindungsprotokoll des NAS, daher wird die
Sitzung behalten, solange QVR Pro sie akzeptiert.

## Fehlerbehebung

- „QVR Pro antwortet nicht“: Prüfe Adresse und Port (den der Weboberfläche des
  NAS) und ob Gladys das NAS erreicht.
- „Etwas antwortet, aber nicht wie QVR Pro“: falscher Port, HTTPS auf einem
  HTTP-Port aktiviert (oder umgekehrt), oder QVR Pro nicht installiert.
- „hat Benutzer oder Passwort abgelehnt“: Korrigiere sie und speichere. Hat QTS
  die Adresse von Gladys nach Fehlversuchen gesperrt, entsperre sie unter
  Systemsteuerung → Sicherheit → IP-Zugriffsschutz.
- „Zwei-Schritt-Verifizierung“: Lege für Gladys einen Benutzer ohne sie an.
- „Das Konto darf das nicht“: Gib dem Benutzer in QVR Pro die Rechte auf die
  Kameras und nutze dann **Verbindung prüfen**.
- Protokolle: Stelle die Protokollstufe der Integration auf debug, um jede
  Anfrage zu sehen (nie das Passwort oder die Sitzung).

## Grenzen

- Weder Live-Video noch Bewegungsereignisse: Die hier genutzte API liefert nur
  Bilder und den Aufnahmezustand.
- Die Bedeutung der Kamerazustände stammt aus aufgezeichneten Antworten
  (`NVR_CAM_CONNECT_IDLE`, `NOT_RECORDING`); die anderen Werte von QVR Pro sind
  nicht dokumentiert und werden erraten (ein Zustand mit „fail“ oder
  „disconnect“ ist offline, jedes „recording“ nimmt auf). Rückmeldungen sind
  willkommen.
- Eine Aufnahme aus Gladys zu stoppen beendet nur eine manuelle Aufnahme.
- Ohne QNAP-NAS entwickelt und getestet (siehe oben).

## Danksagung

API-Aufrufe und Testantworten aus
[pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder), der
Bibliothek der Home-Assistant-Integration `qvr_pro` (Apache 2.0).
