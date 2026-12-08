import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { CAMERA_FILTERS } from '../../lib/cameraFilters';

type Props = {
  selectedId: string;
  onSelect: (id: string) => void;
  onClose?: () => void;
};

export function FilterPicker({ selectedId, onSelect, onClose }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <Text style={styles.title}>Filtros</Text>
        {onClose && (
          <TouchableOpacity
            onPress={(e) => {
              e?.stopPropagation?.();
              onClose();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.close}>✕</Text>
          </TouchableOpacity>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {CAMERA_FILTERS.map((f) => {
          const active = f.id === selectedId;
          return (
            <TouchableOpacity
              key={f.id}
              style={styles.item}
              onPress={() => onSelect(f.id)}
              activeOpacity={0.85}
            >
              <View style={[styles.swatchOuter, active && styles.swatchOuterActive]}>
                <View style={[styles.swatch, { backgroundColor: f.swatch }]}>
                  {f.layers.slice(0, 2).map((layer, i) => (
                    <View
                      key={`${f.id}-l-${i}`}
                      style={[
                        StyleSheet.absoluteFillObject,
                        { backgroundColor: layer.color, opacity: Math.min(layer.opacity + 0.25, 0.55) },
                      ]}
                    />
                  ))}
                  {f.id === 'normal' && <Text style={styles.normalMark}>∅</Text>}
                </View>
              </View>
              <Text style={[styles.name, active && styles.nameActive]} numberOfLines={1}>
                {f.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: 'rgba(0,0,0,0.78)',
    paddingTop: 10,
    paddingBottom: 14,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  title: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  close: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  row: {
    paddingHorizontal: 12,
    gap: 14,
  },
  item: {
    alignItems: 'center',
    width: 72,
  },
  swatchOuter: {
    padding: 3,
    borderRadius: 40,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchOuterActive: {
    borderColor: '#FFFFFF',
  },
  swatch: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  normalMark: {
    color: '#111',
    fontSize: 20,
    fontWeight: '700',
    zIndex: 2,
  },
  name: {
    marginTop: 6,
    color: 'rgba(255,255,255,0.65)',
    fontSize: 11,
    fontWeight: '600',
  },
  nameActive: {
    color: '#FFFFFF',
  },
});
