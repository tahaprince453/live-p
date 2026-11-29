import { useState } from "react";
import profileAsset from "@/assets/taha-profile-2026.jpg.asset.json";
import previousAsset from "@/assets/taha-profile-live.jpg.asset.json";

export const profilePhotoUrl = profileAsset.url;

export function ProfilePhoto() {
  const [usePrevious, setUsePrevious] = useState(false);
  return (
    <img
      src={usePrevious ? previousAsset.url : profilePhotoUrl}
      alt="Taha Amjad — AI Automation Specialist"
      className="h-full w-full object-cover object-center transition-transform duration-700 ease-out hover:scale-110"
      loading="eager"
      width={1024}
      height={1024}
      fetchPriority="high"
      onError={() => {
        if (!usePrevious) setUsePrevious(true);
      }}
    />
  );
}