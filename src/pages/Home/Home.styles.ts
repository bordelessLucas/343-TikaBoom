import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000',
    },
    empty: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 40,
        gap: 8,
    },
    emptyTitle: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: '800',
        textAlign: 'center',
    },
    emptyText: {
        color: 'rgba(255,255,255,0.65)',
        fontSize: 14,
        lineHeight: 20,
        textAlign: 'center',
    },
});
