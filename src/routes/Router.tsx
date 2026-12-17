import React from "react";
import { Login } from "../pages/Login/Login";
import { Register } from "../pages/Register/Register";
import { Home } from "../pages/Home/Home";
import { Profile } from "../pages/Profile/Profile";
import { Messages } from "../pages/Messages/Messages";
import { CreateVideo } from "../pages/CreateVideo/CreateVideo";
import { MyProfile } from "../pages/MyProfile/MyProfile";
import { Chat } from "../pages/Chat/Chat";
import { Search } from "../pages/Search/Search";
import { Live } from "../pages/Live/Live";
import { Cameras } from "../pages/Cameras/Cameras";
import { Friends } from "../pages/Friends/Friends";
import { Settings } from "../pages/Settings/Settings";
import { Wallet } from "../pages/Wallet/Wallet";
import { Deposit } from "../pages/Deposit/Deposit";
import { Withdraw } from "../pages/Withdraw/Withdraw";
import { StoriesCreate } from "../pages/StoriesCreate/StoriesCreate";
import { StoriesViewer } from "../pages/StoriesViewer/StoriesViewer";
import { Groups } from "../pages/Groups/Groups";
import { GroupChat } from "../pages/GroupChat/GroupChat";
import { LiveWatch } from "../pages/LiveWatch/LiveWatch";
import { GiftProfile } from "../pages/GiftProfile/GiftProfile";
import { RealGifts } from "../pages/RealGifts/RealGifts";
import { Admin } from "../pages/Admin/Admin";
import { MerchantLogin } from "../pages/MerchantLogin/MerchantLogin";
import { MerchantPortal } from "../pages/MerchantPortal/MerchantPortal";
import { MerchantRegister } from "../pages/MerchantRegister/MerchantRegister";
import { Store } from "../pages/Store/Store";
import { Pet } from "../pages/Pet/Pet";
import { useNavigation } from "./NavigationContext";
import { BottomNavigation } from "../components/BottomNavigation/BottomNavigation";

export const Router = () => {
  const { currentScreen } = useNavigation();

  const renderScreen = () => {
    switch (currentScreen) {
      case "Login":
        return <Login />;
      case "Register":
        return <Register />;
      case "Home":
        return <Home />;
      case "Profile":
        return <Profile />;
      case "Messages":
        return <Messages />;
      case "CreateVideo":
        return <CreateVideo />;
      case "MyProfile":
        return <MyProfile />;
      case "Chat":
        return <Chat />;
      case "Search":
        return <Search />;
      case "Live":
        return <Live />;
      case "Cameras":
        return <Cameras />;
      case "Friends":
        return <Friends />;
      case "Settings":
        return <Settings />;
      case "Wallet":
        return <Wallet />;
      case "Deposit":
        return <Deposit />;
      case "Withdraw":
        return <Withdraw />;
      case "StoriesCreate":
        return <StoriesCreate />;
      case "StoriesViewer":
        return <StoriesViewer />;
      case "Groups":
        return <Groups />;
      case "GroupChat":
        return <GroupChat />;
      case "LiveWatch":
        return <LiveWatch />;
      case "GiftProfile":
        return <GiftProfile />;
      case "RealGifts":
        return <RealGifts />;
      case "Pet":
        return <Pet />;
      case "Admin":
        return <Admin />;
      case "MerchantLogin":
        return <MerchantLogin />;
      case "MerchantPortal":
        return <MerchantPortal />;
      case "MerchantRegister":
        return <MerchantRegister />;
      case "Store":
        return <Store />;
      default:
        return <Login />;
    }
  };

  // Câmera / assistir live: tela cheia sem bottom nav (lista de lives mantém a nav)
  const showBottomNav = ["Home", "Live", "Cameras", "Messages", "MyProfile", "Friends", "Store"].includes(currentScreen);

  return (
    <>
      {renderScreen()}
      {showBottomNav && <BottomNavigation />}
    </>
  );
};

