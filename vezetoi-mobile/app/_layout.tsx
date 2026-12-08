import '../src/global.css'

import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { PanelUIProvider } from 'panelui-native/provider'
import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Uniwind } from 'uniwind'

import { ErrorBoundary } from '@/components/error-boundary'
import { AuthProvider, useAuth } from '@/features/auth/auth-context'
import { BiometricLockProvider } from '@/features/auth/biometric-lock'
import { PeriodProvider } from '@/features/period/period-context'
import { FlagsProvider } from '@/features/tenant/flags-context'
import { initMonitoring, wrapRoot } from '@/lib/monitoring'
import { colors } from '@/theme'

initMonitoring()
void SplashScreen.preventAutoHideAsync()

function RootNavigator() {
  const { loading } = useAuth()

  useEffect(() => {
    if (!loading) {
      void SplashScreen.hideAsync()
    }
  }, [loading])

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.app
        }}
      >
        <ActivityIndicator color={colors.ink} />
      </View>
    )
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.app }
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="(app)" />
      </Stack>
    </>
  )
}

Uniwind.setTheme('light')

function RootLayout() {
  return (
    <ErrorBoundary>
      <PanelUIProvider>
        <AuthProvider>
          <FlagsProvider>
            <PeriodProvider>
              <BiometricLockProvider>
                <RootNavigator />
              </BiometricLockProvider>
            </PeriodProvider>
          </FlagsProvider>
        </AuthProvider>
      </PanelUIProvider>
    </ErrorBoundary>
  )
}

export default wrapRoot(RootLayout)
