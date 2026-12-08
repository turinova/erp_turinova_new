import { Component, type ErrorInfo, type ReactNode } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { captureException } from '@/lib/monitoring'
import { colors, radius, space } from '@/theme'

type Props = {
  children: ReactNode
}

type State = {
  error: Error | null
}

/** Root biztonsági háló — PanelUI nélkül is működik (natív Pressable). */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    captureException(error, { componentStack: info.componentStack })
  }

  private retry = () => {
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.box}>
          <Text style={styles.title}>Valami elromlott</Text>
          <Text style={styles.body}>
            Az app váratlan hibába ütközött. Próbáld újra; ha nem javul, írj:
            info@turinova.hu
          </Text>
          <Pressable
            onPress={this.retry}
            style={({ pressed }) => [
              styles.btn,
              pressed && styles.btnPressed
            ]}
            accessibilityRole="button"
          >
            <Text style={styles.btnLabel}>Újrapróbálás</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    )
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.app },
  box: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space[5],
    gap: space[3]
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.ink
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSecondary,
    marginBottom: space[2]
  },
  btn: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center'
  },
  btnPressed: { opacity: 0.85 },
  btnLabel: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: '600'
  }
})
