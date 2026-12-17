import {StyleSheet} from 'react-native';

export const styles = StyleSheet.create({
    container:{
        flex: 1,
        padding: 20,
    },
    logo: {
        width: '100%',
        maxWidth: 400,
        height: 88,
        resizeMode: 'contain',
        marginBottom: 20,
        alignSelf: 'center',
    },
    input:{
        width: '100%',
        height: 50,
        backgroundColor: '#2d2d44',
        borderRadius: 12,
        paddingHorizontal: 16,
        color: '#FFFFFF',
        fontSize: 16,
        marginBottom: 12,
    },
    legalHint: {
        color: 'rgba(255,255,255,0.55)',
        fontSize: 12,
        textAlign: 'center',
        marginBottom: 10,
        lineHeight: 17,
    },
    errorText:{
        color: '#FF6B6B',
        fontSize: 14,
        marginBottom: 12,
        textAlign: 'center',
        width: '100%',
    },
    warnText: {
        color: '#F5C542',
        fontSize: 13,
        marginBottom: 12,
        textAlign: 'center',
        width: '100%',
    },
    registerButton:{
        width: "100%",
        height: 50,
        backgroundColor: '#C0F93C',
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 8,
        marginTop: 16,
    },
    registerButtonText:{
        color: '#111111',
        fontSize: 16,
        fontWeight: 'bold',
    },
    loginLink:{
        marginTop: 16,
        paddingVertical: 8,
    },
    loginLinkText:{
        color: 'rgb(111, 1, 117)',
        textShadowColor: 'rgb(255, 255, 255)',
        textShadowOffset: {width: 0.2, height: 0.1},
        textShadowRadius: 0.6,
        fontSize: 14,
        textAlign: 'center',
    },
});

