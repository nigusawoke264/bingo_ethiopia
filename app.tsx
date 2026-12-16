import { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import {
  NotoSansEthiopic_400Regular,
  NotoSansEthiopic_700Bold,
} from '@expo-google-fonts/noto-sans-ethiopic';
import {
  CalendarDays,
  House,
  Landmark,
  RefreshCw,
  Settings,
} from 'lucide-react-native';
import type {
  AppPreferences,
  EthiopianDate,
  PersonalEvent,
  TabKey,
} from './src/types/calendar';
import { getTranslations } from './src/constants/translations';
import { PALETTES } from './src/constants/theme';
import {
  cancelEventReminder,
  initializeNotifications,
  scheduleEventReminder,
} from './src/services/notifications';
import { getHolidaysForEthiopianYear } from './src/services/holidays';
import {
  DEFAULT_PREFERENCES,
  loadEvents,
  loadPreferences,
  saveEvents,
  savePreferences,
} from './src/services/storage';
import {
  compareEthiopianDates,
  getTodayEthiopianDate,
} from './src/utils/ethiopianCalendar';
import HomeScreen from './src/screens/HomeScreen';
import CalendarScreen from './src/screens/CalendarScreen';
import ConverterScreen from './src/screens/ConverterScreen';
import HolidaysScreen from './src/screens/HolidaysScreen';
import SettingsScreen from './src/screens/SettingsScreen';

SplashScreen.preventAutoHideAsync().catch((reason: unknown) => {
  console.warn('Unable to keep the splash screen visible while loading fonts.', reason);
});

const TABS: Array<{
  key: TabKey;
  title: keyof ReturnType<typeof getTranslations>;
  icon: typeof House;
}> = [
  { key: 'home', title: 'home', icon: House },
  { key: 'calendar', title: 'calendar', icon: CalendarDays },
  { key: 'converter', title: 'converter', icon: RefreshCw },
  { key: 'holidays', title: 'holidays', icon: Landmark },
  { key: 'settings', title: 'settings', icon: Settings },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const [fontsLoaded, fontError] = useFonts({
    NotoSansEthiopic_400Regular,
    NotoSansEthiopic_700Bold,
  });

  useEffect(() => {
    if (!fontsLoaded && !fontError) return;
    SplashScreen.hideAsync().catch((reason: unknown) => {
      console.warn('Unable to hide the splash screen.', reason);
    });
  }, [fontError, fontsLoaded]);

  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [events, setEvents] = useState<PersonalEvent[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [selectedDate, setSelectedDate] = useState<EthiopianDate>(getTodayEthiopianDate);
  const [today, setToday] = useState<EthiopianDate>(getTodayEthiopianDate);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const palette = PALETTES[preferences.theme];
  const t = useMemo(() => getTranslations(preferences.language), [preferences.language]);
  const currentYearHolidays = useMemo(
    () => getHolidaysForEthiopianYear(selectedDate.year),
    [selectedDate.year],
  );
  const todayHolidays = useMemo(
    () => getHolidaysForEthiopianYear(today.year),
    [today.year],
  );

  useEffect(() => {
    let midnightTimeout: ReturnType<typeof setTimeout> | undefined;

    function refreshTodayAndSchedule() {
      if (midnightTimeout !== undefined) clearTimeout(midnightTimeout);
      const currentToday = getTodayEthiopianDate();
      setToday((previous) =>
        compareEthiopianDates(previous, currentToday) === 0
          ? previous
          : currentToday,
      );

      const now = new Date();
      const nextLocalMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      midnightTimeout = setTimeout(
        refreshTodayAndSchedule,
        nextLocalMidnight.getTime() - now.getTime() + 250,
      );
    }

    refreshTodayAndSchedule();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshTodayAndSchedule();
    });

    return () => {
      if (midnightTimeout !== undefined) clearTimeout(midnightTimeout);
      subscription.remove();
    };
  }, []);

  async function loadAppData() {
    setLoading(true);
    setLoadError('');
    try {
      const [savedEvents, savedPreferences] = await Promise.all([
        loadEvents(),
        loadPreferences(),
      ]);
      setEvents(savedEvents);
      setPreferences(savedPreferences);
      setLoading(false);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : t.loadingError);
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAppData();
  }, []);

  useEffect(() => {
    if (loading || loadError) return;
    initializeNotifications(preferences.language).catch((reason: unknown) => {
      setNotice(reason instanceof Error ? reason.message : t.reminderUnavailable);
    });
  }, [loading, loadError, preferences.language, t.reminderUnavailable]);

  async function handleSaveEvent(event: PersonalEvent): Promise<void> {
    const previous = events.find((item) => item.id === event.id);
    let notificationId: string | undefined;
    let canScheduleReminder = true;
    if (previous?.notificationId) {
      try {
        await cancelEventReminder(previous.notificationId);
      } catch (reason) {
        notificationId = previous.notificationId;
        canScheduleReminder = false;
        setNotice(
          reason instanceof Error ? reason.message : t.reminderUnavailable,
        );
      }
    }
    const baseEvent: PersonalEvent = { ...event, notificationId };
    const baseEvents = [
      ...events.filter((item) => item.id !== event.id),
      baseEvent,
    ].sort((left, right) => compareEthiopianDates(left.date, right.date));
    await saveEvents(baseEvents);
    setEvents(baseEvents);
    if (canScheduleReminder) setNotice(t.eventSaved);

    if (!event.reminder) return;
    if (!canScheduleReminder) return;
    if (!preferences.notificationsEnabled) {
      setNotice(t.reminderOff);
      return;
    }

    try {
      const notificationId = await scheduleEventReminder(
        baseEvent,
        preferences.language,
      );
      if (!notificationId) return;
      const updatedEvent = { ...baseEvent, notificationId };
      const updatedEvents = baseEvents.map((item) =>
        item.id === event.id ? updatedEvent : item,
      );
      try {
        await saveEvents(updatedEvents);
        setEvents(updatedEvents);
      } catch (reason) {
        await cancelEventReminder(notificationId);
        throw reason;
      }
    } catch (reason) {
      setNotice(
        reason instanceof Error
          ? `${t.reminderUnavailable} ${reason.message}`
          : t.reminderUnavailable,
      );
    }
  }

  async function handleDeleteEvent(event: PersonalEvent): Promise<void> {
    await cancelEventReminder(event.notificationId);
    const updatedEvents = events.filter((item) => item.id !== event.id);
    await saveEvents(updatedEvents);
    setEvents(updatedEvents);
    setNotice(t.eventDeleted);
  }

  async function handlePreferencesChange(next: AppPreferences): Promise<void> {
    await savePreferences(next);
    setPreferences(next);

    if (preferences.notificationsEnabled === next.notificationsEnabled) return;
    if (!next.notificationsEnabled) {
      const cancellationResults = await Promise.allSettled(
        events.map((event) => cancelEventReminder(event.notificationId)),
      );
      const eventsWithoutNotifications = events.map((event, index) =>
        cancellationResults[index].status === 'rejected'
          ? event
          : { ...event, notificationId: undefined },
      );
      await saveEvents(eventsWithoutNotifications);
      setEvents(eventsWithoutNotifications);
      const failedCancellations = cancellationResults.filter(
        (result) => result.status === 'rejected',
      );
      if (failedCancellations.length > 0) {
        setNotice(
          failedCancellations
            .map((result) =>
              result.status === 'rejected'
                ? result.reason instanceof Error
                  ? result.reason.message
                  : t.reminderUnavailable
                : '',
            )
            .join('\n'),
        );
      }
      return;
    }

    const scheduledEvents = [...events];
    const failures: string[] = [];
    for (let index = 0; index < scheduledEvents.length; index += 1) {
      const event = scheduledEvents[index];
      if (!event.reminder || event.notificationId) continue;
      try {
        const notificationId = await scheduleEventReminder(event, next.language);
        if (notificationId) scheduledEvents[index] = { ...event, notificationId };
      } catch (reason) {
        failures.push(
          reason instanceof Error ? reason.message : t.reminderUnavailable,
        );
      }
    }
    await saveEvents(scheduledEvents);
    setEvents(scheduledEvents);
    if (failures.length > 0) setNotice(failures.join('\n'));
  }

  const renderActiveScreen = () => {
    const common = {
      palette,
      t,
      language: preferences.language,
    };
    switch (activeTab) {
      case 'home':
        return (
          <HomeScreen
            {...common}
            today={today}
            events={events}
            holidays={todayHolidays}
            ethiopianNumerals={preferences.ethiopianNumerals}
            onNavigate={setActiveTab}
            onSelectDate={setSelectedDate}
          />
        );
      case 'calendar':
        return (
          <CalendarScreen
            {...common}
            selectedDate={selectedDate}
            events={events}
            holidays={currentYearHolidays}
            ethiopianNumerals={preferences.ethiopianNumerals}
            onChangeDate={setSelectedDate}
            onSaveEvent={handleSaveEvent}
            onDeleteEvent={handleDeleteEvent}
          />
        );
      case 'converter':
        return (
          <ConverterScreen
            {...common}
            ethiopianNumerals={preferences.ethiopianNumerals}
          />
        );
      case 'holidays':
        return (
          <HolidaysScreen
            {...common}
            holidays={currentYearHolidays}
            ethiopianNumerals={preferences.ethiopianNumerals}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            palette={palette}
            preferences={preferences}
            t={t}
            onChange={handlePreferencesChange}
          />
        );
    }
  };

  if (!fontsLoaded) {
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: palette.background }]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        <StatusBar style={preferences.theme === 'dark' ? 'light' : 'dark'} />
        <Text style={{ color: fontError ? palette.danger : palette.text, textAlign: 'center', marginTop: 32, paddingHorizontal: 20 }}>
          {fontError ? `Amharic font could not be loaded: ${fontError.message}` : t.loading}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: palette.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <StatusBar style={preferences.theme === 'dark' ? 'light' : 'dark'} />
      {loading ? (
        <View style={styles.center}>
          <Text style={{ color: palette.text, fontFamily: 'NotoSansEthiopic_400Regular' }}>
            {t.loading}
          </Text>
        </View>
      ) : loadError ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={[styles.errorTitle, { color: palette.danger }]}>
            {t.loadingError}
          </Text>
          <Text style={[styles.errorMessage, { color: palette.muted }]}>
            {loadError}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadAppData()}
            style={[styles.retryButton, { backgroundColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
              {t.retry}
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          {notice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={() => setNotice('')}
              style={[styles.notice, { backgroundColor: palette.surfaceAlt }]}
            >
              <Text style={{ color: palette.text, flex: 1, fontFamily: 'NotoSansEthiopic_400Regular' }}>
                {notice}
              </Text>
              <Text style={{ color: palette.muted, fontSize: 20 }}>×</Text>
            </Pressable>
          ) : null}
          <View style={styles.content}>{renderActiveScreen()}</View>
          <View
            style={[
              styles.tabBar,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.key;
              const Icon = tab.icon;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={t[tab.title]}
                  onPress={() => setActiveTab(tab.key)}
                  style={styles.tab}
                >
                  <Icon
                    size={20}
                    color={selected ? palette.primary : palette.muted}
                    strokeWidth={selected ? 2.5 : 1.8}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tabText,
                      { color: selected ? palette.primary : palette.muted },
                      selected && styles.selectedTabText,
                    ]}
                  >
                    {t[tab.title]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  errorTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  errorMessage: { textAlign: 'center' },
  retryButton: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  tabBar: { width: '100%', maxWidth: 760, alignSelf: 'center', flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 7, paddingBottom: 8 },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 },
  tabText: { fontSize: 10, fontFamily: 'NotoSansEthiopic_400Regular' },
  selectedTabText: { fontWeight: '700' },
});
