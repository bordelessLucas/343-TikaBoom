import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationProvider } from "./src/routes/NavigationContext";
import { Router } from "./src/routes/Router";
import { ActionToastProvider } from "./src/components/ActionToast/ActionToast";
import { InAppNotificationPush } from "./src/components/InAppNotificationPush/InAppNotificationPush";
import { PushRegistration } from "./src/components/PushRegistration/PushRegistration";
import { ProfileCompletionGate } from "./src/components/ProfileCompletionGate/ProfileCompletionGate";

function App() {
  return (
    <SafeAreaProvider>
      <ActionToastProvider>
        <NavigationProvider>
          <ProfileCompletionGate>
            <Router />
            <InAppNotificationPush />
            <PushRegistration />
          </ProfileCompletionGate>
        </NavigationProvider>
      </ActionToastProvider>
    </SafeAreaProvider>
  );
}

export default App;
