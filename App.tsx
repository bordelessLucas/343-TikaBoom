import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationProvider } from "./src/routes/NavigationContext";
import { Router } from "./src/routes/Router";
import { ActionToastProvider } from "./src/components/ActionToast/ActionToast";

function App() {
  return (
    <SafeAreaProvider>
      <ActionToastProvider>
        <NavigationProvider>
          <Router />
        </NavigationProvider>
      </ActionToastProvider>
    </SafeAreaProvider>
  );
}

export default App;
