# Ethiopian Calendar

**Your Ethiopian Date, Your Tradition.**

A shared React Native + Expo app for Android and iOS. It includes a time-zone-safe Ethiopian calendar conversion engine, month browsing with personal-event and fixed-holiday markers, Gregorian/Ethiopian conversion, local personal events, reminders, search, English/Amharic labels, and light/dark themes.

## Requirements

- Node.js 22.13 or newer (required by the current Expo SDK)
- npm
- Android Studio and an Android SDK for local Android builds
- macOS with Xcode for local iOS builds, or an Expo EAS account for cloud iOS builds

## Install and run

```powershell
npm install
npm test
npm run typecheck
npm start
```

In the Expo terminal, press `a` to open an Android emulator or scan the QR code with Expo Go on a compatible device. For a development build with local notifications, use `npm run android` or `npm run ios`.

## Calendar engine

`src/utils/ethiopianCalendar.ts` owns conversion and validation; UI code does not perform date arithmetic. It uses integer Julian day numbers and UTC day arithmetic to avoid daylight-saving and time-zone drift. Ethiopian leap years are years congruent to 3 modulo 4; Pagume has five days in ordinary years and six in leap years.

The Node built-in test runner checks reference New Year boundaries (Ethiopian 2015-01-01 = Gregorian 2022-09-11; Ethiopian 2016-01-01 = Gregorian 2023-09-12), leap-day cases, Pagume, numeral formatting, holiday dates, and round trips across 51 Ethiopian years.

## Holidays and variable dates

Enkutatash, Meskel, Genna, Timket, Adwa Victory Day, Patriots’ Victory Day, and Downfall of the Derg use fixed Ethiopian dates. International Women’s Day uses March 8 Gregorian. Ethiopian dates are converted locally.

**Eid al-Fitr and Eid al-Adha are listed without dates.** Their dates depend on local moon-sighting practice; no date is guessed or fetched. Add a verified local source and its update policy before enabling those dates.

## Events and reminders

Personal events and preferences use AsyncStorage on the device. Event reminders are local notifications scheduled for 9:00 AM device-local time on the Gregorian equivalent of the Ethiopian event date. Notification permission is requested only when scheduling a reminder. Notifications may be unavailable in Expo Go on some SDK/device combinations; use a development or production build to verify them.

## Build

### Android

Install Android Studio and its SDK, enable USB debugging for a physical device (or start an emulator), then:

```powershell
npm run android
```

For distributable cloud builds:

```powershell
npx eas-cli build --platform android --profile production
```

### iOS

On macOS with Xcode:

```powershell
npm run ios
```

For a cloud build from Windows or macOS:

```powershell
npx eas-cli build --platform ios --profile production
```

The first EAS build requires signing credentials and an Apple Developer account for App Store distribution.

## Project layout

```text
app.tsx                         App shell and tab navigation
src/components/                 Shared UI components
src/constants/                  Calendar names, translations, palettes
src/screens/                    Home, calendar, converter, holidays, settings
src/services/                   Holidays, notifications, local persistence
src/types/                      Shared TypeScript types
src/utils/                      Ethiopian calendar engine
tests/                          Node built-in calendar/holiday tests
assets/                         App icon and splash artwork
```

The original Bingo implementation files are retained but are no longer the app entry point.

## Privacy

Calendar conversions are performed offline. Personal event titles, descriptions, dates, preferences, and reminder identifiers are stored locally; they are not sent to a server. AsyncStorage is local app storage and is not encrypted, so do not store sensitive information in event descriptions.
