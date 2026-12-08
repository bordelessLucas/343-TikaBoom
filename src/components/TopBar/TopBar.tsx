import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '../../routes/NavigationContext';
import { styles } from './TopBar.styles';

export type TopBarTab = 'forYou' | 'lives' | 'cameras';

interface TopBarProps {
    activeTab: TopBarTab;
    onTabChange: (tab: TopBarTab) => void;
    liveMode?: 'lives' | 'battle';
    onLiveModeChange?: (mode: 'lives' | 'battle') => void;
}

export const TopBar = ({ activeTab, onTabChange, liveMode, onLiveModeChange }: TopBarProps) => {
    const { navigate, currentScreen } = useNavigation();
    const insets = useSafeAreaInsets();

    const handleTabPress = (tab: TopBarTab) => {
        if (tab === 'forYou' && currentScreen !== 'Home') {
            navigate('Home');
        } else if (tab === 'lives' && currentScreen !== 'Live') {
            navigate('Live');
        } else if (tab === 'cameras' && currentScreen !== 'Cameras') {
            navigate('Cameras');
        }
        onTabChange(tab);
    };

    return (
        <LinearGradient
            colors={['rgba(0, 0, 0, 0.85)', 'rgba(0, 0, 0, 0.7)', 'rgba(0, 0, 0, 0.5)', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            pointerEvents="box-none"
            style={[styles.gradientContainer, { paddingTop: Math.max(insets.top, 8) + 2 }]}
        >
            <View style={styles.container} pointerEvents="box-none">
                <TouchableOpacity
                    style={styles.tab}
                    onPress={() => handleTabPress('forYou')}
                >
                    <Text style={[styles.tabText, activeTab === 'forYou' && styles.tabTextActive]}>
                        Para você
                    </Text>
                    {activeTab === 'forYou' && <View style={styles.tabUnderline} />}
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.tab}
                    onPress={() => handleTabPress('lives')}
                >
                    <Text style={[styles.tabText, activeTab === 'lives' && styles.tabTextActive]}>
                        Lives
                    </Text>
                    {activeTab === 'lives' && <View style={styles.tabUnderline} />}
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.tab}
                    onPress={() => handleTabPress('cameras')}
                >
                    <Text style={[styles.tabText, activeTab === 'cameras' && styles.tabTextActive]}>
                        Câmeras
                    </Text>
                    {activeTab === 'cameras' && <View style={styles.tabUnderline} />}
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.searchButton}
                    onPress={() => navigate('Search')}
                >
                    <MaterialIcons name="search" size={22} color="#FFFFFF" />
                </TouchableOpacity>
            </View>

            {activeTab === 'lives' && liveMode && onLiveModeChange && (
                <View style={styles.subMenuContainer}>
                    <TouchableOpacity
                        style={[styles.subMenuTab, liveMode === 'lives' && styles.subMenuTabActive]}
                        onPress={() => onLiveModeChange('lives')}
                    >
                        <Text style={[styles.subMenuText, liveMode === 'lives' && styles.subMenuTextActive]}>
                            Lives
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.subMenuTab, liveMode === 'battle' && styles.subMenuTabActive]}
                        onPress={() => onLiveModeChange('battle')}
                    >
                        <Text style={[styles.subMenuText, liveMode === 'battle' && styles.subMenuTextActive]}>
                            Batalhas
                        </Text>
                    </TouchableOpacity>
                </View>
            )}
        </LinearGradient>
    );
};
