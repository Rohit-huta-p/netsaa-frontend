import { Stack } from 'expo-router';
import { View } from 'react-native';
import ComposerV4 from '@/components/events/composer/v4/ComposerV4';

export default function ComposeScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#121216' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ComposerV4 />
    </View>
  );
}
