import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { SPECIES, type PetMood, type PetPalette } from '../../lib/petConfig';
import type { PetSpecies } from '../../types/models';
import { useReduceMotion } from '../LiveTap/HeartBurst';

export type PetActivity = 'idle' | 'eat' | 'bath' | 'play';

type Props = {
  species: PetSpecies;
  size?: number;
  mood?: PetMood;
  activity?: PetActivity;
  /** Passos curtos enquanto anda */
  walking?: boolean;
  /** Aumente para o pet dar um pulinho */
  reaction?: number;
  /** Olhos felizes por um instante */
  joy?: boolean;
};

type Expression = 'normal' | 'happy' | 'sad';

const INK = '#231B2B';
const PANDA_INK = '#252128';

/* ------------------------------------------------------------------------- */
/* Camadas estáticas por espécie (viewBox 200x200)                            */
/* ------------------------------------------------------------------------- */

function TailArt({ species, p }: { species: PetSpecies; p: PetPalette }) {
  switch (species) {
    case 'dog':
      return <Path d="M142 160 C168 156 178 134 170 116" stroke={p.fur} strokeWidth={15} strokeLinecap="round" fill="none" />;
    case 'cat':
      return (
        <>
          <Path d="M142 168 C190 176 196 128 170 112" stroke={p.fur} strokeWidth={12} strokeLinecap="round" fill="none" />
          <Circle cx={170} cy={112} r={6.5} fill={p.furDark} />
        </>
      );
    case 'tiger':
      return (
        <>
          <Path d="M142 162 C172 160 182 134 172 114" stroke={p.fur} strokeWidth={15} strokeLinecap="round" fill="none" />
          <Path d="M142 162 C172 160 182 134 172 114" stroke={p.furDark} strokeWidth={15} strokeDasharray="5 12" fill="none" />
        </>
      );
    case 'bunny':
      return (
        <>
          <Circle cx={150} cy={168} r={13} fill={p.fur} />
          <Circle cx={150} cy={168} r={13} fill="none" stroke={p.furDark} strokeWidth={1.5} opacity={0.5} />
        </>
      );
    default:
      return <Circle cx={150} cy={170} r={11} fill={p.fur} stroke="#D8D4DC" strokeWidth={1.5} />;
  }
}

function BodyArt({ species, p }: { species: PetSpecies; p: PetPalette }) {
  const feet = species === 'panda' ? PANDA_INK : p.fur;
  return (
    <>
      {species === 'panda' && (
        <>
          <Ellipse cx={55} cy={152} rx={11} ry={22} fill={PANDA_INK} transform="rotate(18 55 152)" />
          <Ellipse cx={145} cy={152} rx={11} ry={22} fill={PANDA_INK} transform="rotate(-18 145 152)" />
        </>
      )}
      <Ellipse cx={100} cy={152} rx={46} ry={34} fill={p.fur} />
      <Ellipse cx={100} cy={160} rx={28} ry={22} fill={p.belly} />
      {species === 'dog' && <Ellipse cx={132} cy={148} rx={13} ry={11} fill={p.furDark} opacity={0.75} />}
      {species === 'tiger' && (
        <>
          <Path d="M62 138 Q72 146 64 158" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" fill="none" />
          <Path d="M56 150 Q66 156 60 166" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" fill="none" />
          <Path d="M138 138 Q128 146 136 158" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" fill="none" />
          <Path d="M144 150 Q134 156 140 166" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" fill="none" />
        </>
      )}
      <Ellipse cx={74} cy={185} rx={17} ry={9} fill={feet} />
      <Ellipse cx={126} cy={185} rx={17} ry={9} fill={feet} />
    </>
  );
}

function EarArt({ species, p }: { species: PetSpecies; p: PetPalette }) {
  switch (species) {
    case 'dog':
      return <Path d="M60 70 C34 62 26 98 38 120 C48 130 64 114 66 92 Z" fill={p.furDark} />;
    case 'cat':
      return (
        <>
          <Path d="M58 76 L50 26 L96 58 Z" fill={p.fur} />
          <Path d="M63 68 L59 38 L84 57 Z" fill={p.inner} />
        </>
      );
    case 'tiger':
      return (
        <>
          <Circle cx={62} cy={62} r={17} fill={p.fur} />
          <Circle cx={62} cy={63} r={9} fill={p.inner} />
        </>
      );
    case 'bunny':
      return (
        <>
          <Ellipse cx={76} cy={38} rx={14} ry={34} fill={p.fur} transform="rotate(-10 76 62)" />
          <Ellipse cx={76} cy={40} rx={7} ry={25} fill={p.inner} transform="rotate(-10 76 62)" />
        </>
      );
    default:
      return <Circle cx={60} cy={60} r={18} fill={PANDA_INK} />;
  }
}

/** Pivô da orelha em % do quadro (origem da rotação) */
const EAR_PIVOT: Record<PetSpecies, string> = {
  dog: '30% 35%',
  cat: '31% 35%',
  tiger: '31% 33%',
  bunny: '38% 33%',
  panda: '30% 32%',
};

function HeadArt({ species, p }: { species: PetSpecies; p: PetPalette }) {
  return (
    <>
      <Ellipse cx={100} cy={100} rx={54} ry={46} fill={p.fur} />
      {species === 'dog' && <Ellipse cx={128} cy={92} rx={22} ry={25} fill={p.furDark} opacity={0.9} />}
      {species === 'panda' && (
        <>
          <Ellipse cx={77} cy={96} rx={14} ry={17} fill={PANDA_INK} transform="rotate(20 77 96)" />
          <Ellipse cx={123} cy={96} rx={14} ry={17} fill={PANDA_INK} transform="rotate(-20 123 96)" />
        </>
      )}
      {species === 'tiger' && (
        <>
          <Path d="M100 56 L100 72" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M84 58 L88 71" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M116 58 L112 71" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M48 98 L62 101" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M49 110 L63 108" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M152 98 L138 101" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M151 110 L137 108" stroke={p.furDark} strokeWidth={5} strokeLinecap="round" />
        </>
      )}
      {species === 'cat' && (
        <>
          <Path d="M92 58 L94 68" stroke={p.furDark} strokeWidth={3.5} strokeLinecap="round" />
          <Path d="M100 56 L100 68" stroke={p.furDark} strokeWidth={3.5} strokeLinecap="round" />
          <Path d="M108 58 L106 68" stroke={p.furDark} strokeWidth={3.5} strokeLinecap="round" />
        </>
      )}
      <Ellipse cx={100} cy={117} rx={27} ry={19} fill={p.belly} />
      <Circle cx={63} cy={113} r={8} fill={p.inner} opacity={0.5} />
      <Circle cx={137} cy={113} r={8} fill={p.inner} opacity={0.5} />
      {(species === 'cat' || species === 'tiger') && (
        <>
          <Path d="M54 116 L30 111" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.85} />
          <Path d="M54 122 L30 126" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.85} />
          <Path d="M146 116 L170 111" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.85} />
          <Path d="M146 122 L170 126" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.85} />
        </>
      )}
    </>
  );
}

function EyesArt({ expression }: { expression: Expression }) {
  if (expression === 'happy') {
    return (
      <>
        <Path d="M67 98 Q77 84 87 98" stroke={INK} strokeWidth={4.5} strokeLinecap="round" fill="none" />
        <Path d="M113 98 Q123 84 133 98" stroke={INK} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      </>
    );
  }
  return (
    <>
      <Ellipse cx={77} cy={96} rx={7.5} ry={9.5} fill={INK} />
      <Ellipse cx={123} cy={96} rx={7.5} ry={9.5} fill={INK} />
      <Circle cx={79.8} cy={92.4} r={2.8} fill="#FFFFFF" />
      <Circle cx={125.8} cy={92.4} r={2.8} fill="#FFFFFF" />
      <Circle cx={75} cy={100} r={1.3} fill="#FFFFFF" opacity={0.8} />
      <Circle cx={121} cy={100} r={1.3} fill="#FFFFFF" opacity={0.8} />
      {expression === 'sad' && (
        <>
          <Path d="M65 82 L88 89" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
          <Path d="M135 82 L112 89" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
        </>
      )}
    </>
  );
}

function FaceArt({ nose, expression, smile }: { nose: string; expression: Expression; smile: boolean }) {
  return (
    <>
      <Path d="M93 106 Q100 101 107 106 Q105 112 100 113 Q95 112 93 106Z" fill={nose} />
      {expression === 'happy' ? (
        <>
          <Path d="M89 117 Q100 136 111 117 Z" fill="#5A1F2E" />
          <Ellipse cx={100} cy={127} rx={6} ry={4} fill="#F58BA3" />
        </>
      ) : expression === 'sad' ? (
        <Path d="M91 124 Q100 116 109 124" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
      ) : smile ? (
        <Path d="M90 118 Q100 127 110 118" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
      ) : (
        <Path d="M93 120 Q100 123 107 120" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
      )}
    </>
  );
}

/* ------------------------------------------------------------------------- */

const MemoTail = React.memo(TailArt);
const MemoBody = React.memo(BodyArt);
const MemoEar = React.memo(EarArt);
const MemoHead = React.memo(HeadArt);

export const PetAvatar = React.memo(function PetAvatar({
  species,
  size = 200,
  mood = 'ok',
  activity = 'idle',
  walking = false,
  reaction = 0,
  joy = false,
}: Props) {
  const p = SPECIES[species];
  const reduce = useReduceMotion();

  const breath = useRef(new Animated.Value(0)).current;
  const wag = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(1)).current;
  const ear = useRef(new Animated.Value(0)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const step = useRef(new Animated.Value(0)).current;
  const act = useRef(new Animated.Value(0)).current;
  const fly = useRef(new Animated.Value(0)).current;

  const expression: Expression =
    joy || activity !== 'idle' ? 'happy' : mood === 'sad' || mood === 'hungry' || mood === 'dirty' ? 'sad' : 'normal';
  const expressionRef = useRef(expression);
  expressionRef.current = expression;

  // Respiração
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breath, reduce]);

  // Rabinho: rápido quando feliz, lento quando triste
  const happyTail = mood === 'happy' || expression === 'happy';
  const lowTail = mood === 'sad' || mood === 'hungry' || mood === 'dirty';
  useEffect(() => {
    if (reduce) return;
    const dur = happyTail ? 320 : lowTail ? 1300 : 650;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wag, { toValue: 1, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(wag, { toValue: -1, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [wag, happyTail, lowTail, reduce]);

  // Piscar e mexer as orelhas em intervalos aleatórios
  useEffect(() => {
    if (reduce) return;
    let alive = true;
    let blinkT: ReturnType<typeof setTimeout>;
    let earT: ReturnType<typeof setTimeout>;

    const doBlink = () => {
      if (!alive) return;
      if (expressionRef.current !== 'happy') {
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.08, duration: 70, useNativeDriver: true }),
          Animated.timing(blink, { toValue: 1, duration: 110, useNativeDriver: true }),
        ]).start();
      }
      blinkT = setTimeout(doBlink, 2200 + Math.random() * 3200);
    };
    const doEar = () => {
      if (!alive) return;
      Animated.sequence([
        Animated.timing(ear, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(ear, { toValue: -0.6, duration: 120, useNativeDriver: true }),
        Animated.timing(ear, { toValue: 0.8, duration: 110, useNativeDriver: true }),
        Animated.timing(ear, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start();
      earT = setTimeout(doEar, 3500 + Math.random() * 4500);
    };
    blinkT = setTimeout(doBlink, 1200 + Math.random() * 1500);
    earT = setTimeout(doEar, 2500 + Math.random() * 2500);
    return () => {
      alive = false;
      clearTimeout(blinkT);
      clearTimeout(earT);
    };
  }, [blink, ear, reduce]);

  // Pulinho de reação
  const firstReaction = useRef(true);
  useEffect(() => {
    if (firstReaction.current) {
      firstReaction.current = false;
      return;
    }
    if (reduce) return;
    hop.stopAnimation();
    hop.setValue(0);
    Animated.sequence([
      Animated.timing(hop, { toValue: 1, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(hop, { toValue: 0, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [reaction, hop, reduce]);

  // Passinhos ao andar
  useEffect(() => {
    if (!walking || reduce) {
      step.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(step, { toValue: 1, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(step, { toValue: 0, duration: 150, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [walking, step, reduce]);

  // Atividade: comer (cabeça mexe), banho (sacode), brincar (pula)
  useEffect(() => {
    act.setValue(0);
    if (activity === 'idle' || reduce) return;
    const up = activity === 'bath' ? 90 : activity === 'play' ? 190 : 260;
    const down = activity === 'bath' ? 90 : activity === 'play' ? 230 : 260;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(act, { toValue: 1, duration: up, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(act, { toValue: 0, duration: down, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [activity, act, reduce]);

  // Moscas quando está sujo
  useEffect(() => {
    if (mood !== 'dirty' || reduce) return;
    const loop = Animated.loop(
      Animated.timing(fly, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true })
    );
    fly.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [mood, fly, reduce]);

  const isEat = activity === 'eat';
  const isBath = activity === 'bath';
  const isPlay = activity === 'play';

  const hopY = hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.14] });
  const stepY = step.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.03] });
  const playY = act.interpolate({ inputRange: [0, 1], outputRange: [0, isPlay ? -size * 0.12 : 0] });
  const groupY = Animated.add(Animated.add(hopY, stepY), playY);
  const shake = act.interpolate({ inputRange: [0, 1], outputRange: isBath ? ['-3deg', '3deg'] : ['0deg', '0deg'] });
  const shadowScale = hop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] });

  const bodyScaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] });
  const headBob = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.008] });
  const eatDip = act.interpolate({ inputRange: [0, 1], outputRange: [0, isEat ? size * 0.05 : 0] });
  const headY = Animated.add(headBob, eatDip);
  const headTilt = act.interpolate({ inputRange: [0, 1], outputRange: ['0deg', isEat ? '9deg' : '0deg'] });

  const tailAmp = happyTail ? 16 : lowTail ? 5 : 10;
  const tailRot = wag.interpolate({ inputRange: [-1, 1], outputRange: [`${-tailAmp}deg`, `${tailAmp}deg`] });
  const earRot = ear.interpolate({ inputRange: [-1, 1], outputRange: ['-12deg', '12deg'] });
  const floppy = species === 'dog';
  // orelhas caem um pouco quando o pet está mal
  const earBase = lowTail ? '10deg' : '0deg';
  const earTransform = floppy ? [{ rotate: earRot }] : [{ rotate: earBase }, { rotate: earRot }];

  const layer = { position: 'absolute' as const, left: 0, top: 0, width: size, height: size };
  const smile = mood === 'happy';

  const art = (children: React.ReactNode) => (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      {children}
    </Svg>
  );

  const flyRot = fly.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      {/* sombra no chão */}
      <Animated.View
        style={{
          position: 'absolute',
          left: size * 0.2,
          width: size * 0.6,
          top: size * 0.93,
          height: size * 0.08,
          borderRadius: size,
          backgroundColor: 'rgba(0,0,0,0.28)',
          transform: [{ scaleX: shadowScale }],
        }}
      />

      <Animated.View style={[layer, { transform: [{ translateY: groupY }, { rotate: shake }] }]}>
        {/* rabinho */}
        <Animated.View style={[layer, { transformOrigin: '72% 82%', transform: [{ rotate: tailRot }] }]}>
          {art(<MemoTail species={species} p={p} />)}
        </Animated.View>

        {/* corpo */}
        <Animated.View style={[layer, { transformOrigin: '50% 95%', transform: [{ scaleY: bodyScaleY }] }]}>
          {art(<MemoBody species={species} p={p} />)}
        </Animated.View>

        {/* cabeça */}
        <Animated.View
          style={[layer, { transformOrigin: '50% 80%', transform: [{ translateY: headY }, { rotate: headTilt }] }]}
        >
          {/* orelhas (atrás da cabeça) */}
          <Animated.View style={[layer, { transformOrigin: EAR_PIVOT[species], transform: earTransform }]}>
            {art(<MemoEar species={species} p={p} />)}
          </Animated.View>
          <View style={[layer, { transform: [{ scaleX: -1 }] }]}>
            <Animated.View style={[layer, { transformOrigin: EAR_PIVOT[species], transform: earTransform }]}>
              {art(<MemoEar species={species} p={p} />)}
            </Animated.View>
          </View>

          <View style={layer}>{art(<MemoHead species={species} p={p} />)}</View>

          {/* olhos (piscam) */}
          <Animated.View style={[layer, { transformOrigin: '50% 48%', transform: [{ scaleY: blink }] }]}>
            {art(<EyesArt expression={expression} />)}
          </Animated.View>

          <View style={layer}>{art(<FaceArt nose={p.nose} expression={expression} smile={smile} />)}</View>

          {mood === 'dirty' && !reduce ? (
            <Animated.View style={[layer, { transformOrigin: '50% 45%', transform: [{ rotate: flyRot }] }]}>
              {art(
                <>
                  <Circle cx={100} cy={28} r={3.2} fill="#3C3445" />
                  <Circle cx={99} cy={27} r={1.2} fill="#FFFFFF" opacity={0.8} />
                  <Circle cx={160} cy={96} r={2.6} fill="#3C3445" />
                </>
              )}
            </Animated.View>
          ) : null}
        </Animated.View>
      </Animated.View>
    </View>
  );
});