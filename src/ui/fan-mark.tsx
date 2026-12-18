import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";

/** Ougi mark: a folding fan (ougi) on its rivet (kaname). */
export function FanMark({ size = 64 }: { size?: number }) {
  const ribs = Array.from({ length: 7 }, (_, i) => -60 + i * 20);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="fan" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#d6c9ff" />
          <Stop offset="1" stopColor="#8d74e8" />
        </LinearGradient>
      </Defs>
      <Path d="M50 82 L12 30 A47 47 0 0 1 88 30 Z" fill="url(#fan)" opacity={0.92} />
      {ribs.map(angle => {
        const rad = ((angle - 90) * Math.PI) / 180;
        return <Path key={angle} d={`M50 82 L${50 + Math.cos(rad) * 56} ${82 + Math.sin(rad) * 56}`} stroke="#0f0e14" strokeWidth={1.6} opacity={0.55} />;
      })}
      <Circle cx={50} cy={82} r={5} fill="#f2f0f7" />
    </Svg>
  );
}
