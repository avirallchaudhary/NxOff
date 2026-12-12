import { Image, StyleSheet } from 'react-native';

interface NxOffLogoProps {
  size?: number;
  tintColor?: string;
}

export function NxOffLogo({ size = 48, tintColor }: NxOffLogoProps) {
  return (
    <Image
      source={require('../../assets/nxoff-mark.png')}
      style={[
        styles.mark,
        { width: size, height: size },
        tintColor ? { tintColor } : null,
      ]}
      resizeMode="contain"
      accessibilityLabel="NxOff logo"
    />
  );
}

const styles = StyleSheet.create({
  mark: {
    alignSelf: 'center',
  },
});
