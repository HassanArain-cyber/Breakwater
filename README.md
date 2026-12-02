# Breakwater

A private Android team arena for up to six friends on one phone hotspot or Wi-Fi network. Includes Dry Dock, four weapons, first- and third-person cameras, touch controls, practice against a bot, team and room text chat, respawns and five-minute matches.

## Play

1. Install Breakwater on each phone. Connect everyone to the same hotspot or Wi-Fi.
2. On the host phone select 1v1, 2v2 or 3v3 and tap **Create room**.
3. Guests tap **Join room**. Tap the host's name under **Nearby rooms**, or enter the host's six-digit code. Turn off **Allow nearby quick join** before hosting to require the code.
4. Choose teams and weapons. The host taps **Start match**. Both teams need at least one player. Keep the host's game open.

Quick join admits other devices on the same local network. Code-only rooms stay out of the nearby list. Discovery needs local device-to-device connectivity. A guest network with client isolation can block both methods.

## PC browser on the hotspot

Create a room in the Android app (0.9 or later). Connect the PC to the same Wi-Fi or phone hotspot. Open the PC browser address shown in the host lobby, choose Join room and enter its six-digit code. If multiple addresses appear, use the one for the shared network. Keep the host app in the foreground. The address serves the game while the room is open.

In 0.10 the host can choose **Copy room invite**. Open that link on the shared network, enter a player name and select **Join invited room**. Hold the right mouse button to aim and release it to return to normal view.

Use WASD to move, click the arena to capture the mouse, then left-click to fire. Q aims, Space jumps, Shift sprints, R reloads and T opens chat. Arrow keys and F also support aiming and firing.

## Build

Use Android Studio with JDK 17 and Android SDK 35, or run `./gradlew :arena:assembleDebug` (Windows: `gradlew.bat :arena:assembleDebug`). The development APK is written to `arena/build/outputs/apk/debug/`. The included Gradle wrapper downloads Gradle 8.9 on the first build. Signing keys are local to the developer. A separately signed build installs on a device that has a different signature only after uninstalling the previous build.

## Source

- `arena/java/net/breakwater/arena/` contains the Android activity, local asset server, room server and UDP discovery.
- `arena/assets/game.js` handles controls and sessions. `rules.js` runs the host simulation. `view.js` renders the animated arena in the app's WebView.
- All runtime art, audio generation and rendering code ship in the app. Credits and third-party notices are under `arena/assets/vendor/`.
- The owner phone listens for game traffic on TCP 31984 and discovery on UDP 31985 while hosting. Each phone loads its own interface on loopback. Different internet connections are outside this build's scope.

## Tests

Run `node tests/test_rules.mjs` with Node 22 or later to exercise teams, combat, respawns, cover, movement and bot navigation. Run `python tests/lan_test.py` with JDK 17+, Python Playwright and its Chromium installed to exercise two app sessions, six seats, nearby join, code-only join, chat and disconnection. Tests use the game's actual Java room server. Physical Android hotspot validation requires two phones.
