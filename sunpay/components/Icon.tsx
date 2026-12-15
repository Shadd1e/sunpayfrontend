import React from 'react';
import Svg, {
  Path, Line, Polyline, Rect, Circle, G,
} from 'react-native-svg';

type IconProps = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

export type IconName =
  | 'home' | 'history' | 'services' | 'card' | 'profile'
  | 'bell' | 'chevron-right' | 'chevron-left' | 'chevron-down' | 'x'
  | 'arrow-up' | 'arrow-down' | 'arrow-left' | 'transfer'
  | 'phone' | 'zap' | 'tv' | 'globe'
  | 'wifi' | 'lock' | 'unlock' | 'eye' | 'eye-off'
  | 'user' | 'edit' | 'settings' | 'help' | 'logout' | 'help-circle' | 'log-out' | 'shield' | 'info' | 'map' | 'mail' | 'search'
  | 'sun' | 'moon' | 'qr' | 'nfc' | 'check'
  | 'credit-card' | 'bank' | 'bitcoin' | 'freeze'
  | 'alert' | 'share' | 'copy' | 'download' | 'trash' | 'store'
  | 'star' | 'wallet' | 'plus' | 'bulb' | 'sim' | 'car' | 'gift';

export default function Icon({ name, size = 20, color = '#888', strokeWidth = 1.7 }: IconProps) {
  const p = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };

  const icons: Record<IconName, React.ReactElement> = {
    home: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <Polyline {...p} points="9 22 9 12 15 12 15 22" />
      </Svg>
    ),
    history: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="8" y1="6" x2="21" y2="6" />
        <Line {...p} x1="8" y1="12" x2="21" y2="12" />
        <Line {...p} x1="8" y1="18" x2="21" y2="18" />
        <Line {...p} x1="3" y1="6" x2="3.01" y2="6" />
        <Line {...p} x1="3" y1="12" x2="3.01" y2="12" />
        <Line {...p} x1="3" y1="18" x2="3.01" y2="18" />
      </Svg>
    ),
    services: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="3" />
        <Path {...p} d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
      </Svg>
    ),
    card: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="2" y="5" width="20" height="14" rx="2" />
        <Line {...p} x1="2" y1="10" x2="22" y2="10" />
      </Svg>
    ),
    profile: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <Circle {...p} cx="12" cy="7" r="4" />
      </Svg>
    ),
    bell: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <Path {...p} d="M13.73 21a2 2 0 0 1-3.46 0" />
      </Svg>
    ),
    'chevron-right': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="9 18 15 12 9 6" />
      </Svg>
    ),
    'chevron-left': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="15 18 9 12 15 6" />
      </Svg>
    ),
    'chevron-down': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="6 9 12 15 18 9" />
      </Svg>
    ),
    x: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="18" y1="6" x2="6" y2="18" />
        <Line {...p} x1="6" y1="6" x2="18" y2="18" />
      </Svg>
    ),
    'arrow-up': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="12" y1="19" x2="12" y2="5" />
        <Polyline {...p} points="5 12 12 5 19 12" />
      </Svg>
    ),
    'arrow-down': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="12" y1="5" x2="12" y2="19" />
        <Polyline {...p} points="19 12 12 19 5 12" />
      </Svg>
    ),
    transfer: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="17 1 21 5 17 9" />
        <Path {...p} d="M3 11V9a4 4 0 0 1 4-4h14" />
        <Polyline {...p} points="7 23 3 19 7 15" />
        <Path {...p} d="M21 13v2a4 4 0 0 1-4 4H3" />
      </Svg>
    ),
    phone: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="5" y="2" width="14" height="20" rx="2" />
        <Line {...p} x1="12" y1="18" x2="12.01" y2="18" />
      </Svg>
    ),
    zap: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </Svg>
    ),
    tv: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="2" y="7" width="20" height="14" rx="2" />
        <Path {...p} d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      </Svg>
    ),
    globe: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="10" />
        <Line {...p} x1="2" y1="12" x2="22" y2="12" />
        <Path {...p} d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </Svg>
    ),
    wifi: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M6.3 20.3a8 8 0 0 0 11.4 0" />
        <Path {...p} d="M3.05 13a9 9 0 0 0 17.9 0" />
        <Path {...p} d="M9 12a3 3 0 0 0 6 0" />
      </Svg>
    ),
    lock: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="3" y="11" width="18" height="11" rx="2" />
        <Path {...p} d="M7 11V7a5 5 0 0 1 10 0v4" />
      </Svg>
    ),
    unlock: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="3" y="11" width="18" height="11" rx="2" />
        <Path {...p} d="M7 11V7a5 5 0 0 1 9.9-1" />
      </Svg>
    ),
    eye: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <Circle {...p} cx="12" cy="12" r="3" />
      </Svg>
    ),
    'eye-off': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <Line {...p} x1="1" y1="1" x2="23" y2="23" />
      </Svg>
    ),
    user: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <Circle {...p} cx="12" cy="7" r="4" />
      </Svg>
    ),
    edit: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
        <Path {...p} d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
      </Svg>
    ),
    settings: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="3" />
        <Path {...p} d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </Svg>
    ),
    help: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="10" />
        <Path {...p} d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <Line {...p} x1="12" y1="17" x2="12.01" y2="17" />
      </Svg>
    ),
    logout: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <Polyline {...p} points="16 17 21 12 16 7" />
        <Line {...p} x1="21" y1="12" x2="9" y2="12" />
      </Svg>
    ),
    sun: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="5" />
        <Line {...p} x1="12" y1="1" x2="12" y2="3" />
        <Line {...p} x1="12" y1="21" x2="12" y2="23" />
        <Line {...p} x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <Line {...p} x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <Line {...p} x1="1" y1="12" x2="3" y2="12" />
        <Line {...p} x1="21" y1="12" x2="23" y2="12" />
        <Line {...p} x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <Line {...p} x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </Svg>
    ),
    moon: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </Svg>
    ),
    qr: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="3" y="3" width="7" height="7" rx="1" />
        <Rect {...p} x="14" y="3" width="7" height="7" rx="1" />
        <Rect {...p} x="3" y="14" width="7" height="7" rx="1" />
        <Line {...p} x1="14" y1="14" x2="14" y2="14.01" />
        <Line {...p} x1="18" y1="14" x2="18" y2="14.01" />
        <Line {...p} x1="21" y1="14" x2="21" y2="17" />
        <Line {...p} x1="14" y1="17" x2="17" y2="17" />
        <Line {...p} x1="14" y1="21" x2="17" y2="21" />
        <Line {...p} x1="17" y1="17" x2="17" y2="21" />
        <Line {...p} x1="21" y1="18" x2="21" y2="21" />
        <Line {...p} x1="18" y1="21" x2="21" y2="21" />
      </Svg>
    ),
    nfc: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M6.3 20.3a8 8 0 0 0 11.4 0" />
        <Path {...p} d="M3.05 13a9 9 0 0 0 17.9 0" />
        <Path {...p} d="M9 12a3 3 0 0 0 6 0" />
      </Svg>
    ),
    check: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="20 6 9 17 4 12" />
      </Svg>
    ),
    'credit-card': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="2" y="5" width="20" height="14" rx="2" />
        <Line {...p} x1="2" y1="10" x2="22" y2="10" />
      </Svg>
    ),
    bank: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <Polyline {...p} points="9 22 9 12 15 12 15 22" />
      </Svg>
    ),
    bitcoin: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727" />
      </Svg>
    ),
    freeze: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="12" y1="2" x2="12" y2="22" />
        <Path {...p} d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </Svg>
    ),
    alert: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="12" cy="12" r="10" />
        <Line {...p} x1="12" y1="8" x2="12" y2="12" />
        <Line {...p} x1="12" y1="16" x2="12.01" y2="16" />
      </Svg>
    ),
    share: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle {...p} cx="18" cy="5" r="3" />
        <Circle {...p} cx="6" cy="12" r="3" />
        <Circle {...p} cx="18" cy="19" r="3" />
        <Line {...p} x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
        <Line {...p} x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </Svg>
    ),
    copy: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="9" y="9" width="13" height="13" rx="2" />
        <Path {...p} d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </Svg>
    ),
    download: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <Polyline {...p} points="7 10 12 15 17 10" />
        <Line {...p} x1="12" y1="15" x2="12" y2="3" />
      </Svg>
    ),
    store: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <Path {...p} d="M9 22V12h6v10" />
        <Path {...p} d="M2 9h20" />
      </Svg>
    ),
    'arrow-left': (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="19" y1="12" x2="5" y2="12" />
        <Polyline {...p} points="12 19 5 12 12 5" />
      </Svg>
    ),
    trash: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Polyline {...p} points="3 6 5 6 21 6" />
        <Path {...p} d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        <Path {...p} d="M10 11v6M14 11v6" />
        <Path {...p} d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      </Svg>
    ),
    'help-circle': (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Circle {...p} cx="12" cy="12" r="9" /><Path {...p} d="M9.6 9a2.6 2.6 0 1 1 4.4 1.9c-1 .8-2 1.2-2 2.6" /><Line {...p} x1="12" y1="17" x2="12.01" y2="17" /></Svg>
    ),
    'log-out': (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Path {...p} d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5" /><Polyline {...p} points="14 8 18 12 14 16" /><Line {...p} x1="18" y1="12" x2="8" y2="12" /></Svg>
    ),
    shield: (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Path {...p} d="M12 3l8 3v5c0 5.2-3.4 8.7-8 10-4.6-1.3-8-4.8-8-10V6l8-3z" /><Polyline {...p} points="8.5 12 11 14.5 15.5 9.5" /></Svg>
    ),
    info: (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Circle {...p} cx="12" cy="12" r="9" /><Line {...p} x1="12" y1="10.5" x2="12" y2="16" /><Line {...p} x1="12" y1="7.5" x2="12.01" y2="7.5" /></Svg>
    ),
    map: (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Path {...p} d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3z" /><Line {...p} x1="9" y1="3" x2="9" y2="18" /><Line {...p} x1="15" y1="6" x2="15" y2="21" /></Svg>
    ),
    mail: (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Rect {...p} x="3" y="5" width="18" height="14" rx="2" /><Polyline {...p} points="4 7 12 13 20 7" /></Svg>
    ),
    search: (
      <Svg width={size} height={size} viewBox="0 0 24 24"><Circle {...p} cx="11" cy="11" r="7" /><Line {...p} x1="16.5" y1="16.5" x2="21" y2="21" /></Svg>
    ),
    star: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      </Svg>
    ),
    wallet: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z" />
        <Path {...p} d="M16 3.13a4 4 0 0 1 0 7.75" />
        <Circle {...p} cx="16" cy="14" r="1" fill={color} />
      </Svg>
    ),
    plus: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Line {...p} x1="12" y1="5" x2="12" y2="19" />
        <Line {...p} x1="5" y1="12" x2="19" y2="12" />
      </Svg>
    ),
    gift: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect {...p} x="3" y="8" width="18" height="13" rx="2" />
        <Line {...p} x1="3" y1="12" x2="21" y2="12" />
        <Line {...p} x1="12" y1="8" x2="12" y2="21" />
        <Path {...p} d="M12 8H7.8A2.8 2.8 0 1 1 10 5.2L12 8Z" />
        <Path {...p} d="M12 8h4.2A2.8 2.8 0 1 0 14 5.2L12 8Z" />
      </Svg>
    ),
    bulb: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M12 3C9.1 3 6.8 5.2 6.8 8C6.8 10.1 7.9 11.5 8.7 12.5C9.6 13.6 10.2 14.2 10.4 15L13.6 15C13.8 14.2 14.4 13.6 15.3 12.5C16.1 11.5 17.2 10.1 17.2 8C17.2 5.2 14.9 3 12 3Z" />
        <Polyline {...p} points="13 6.3 10.3 11 12.4 11 10.8 14.2" />
        <Line {...p} x1="10.6" y1="17" x2="13.4" y2="17" />
        <Line {...p} x1="10.9" y1="19" x2="13.1" y2="19" />
        <Line {...p} x1="11.3" y1="21" x2="12.7" y2="21" />
      </Svg>
    ),
    sim: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M8.2 3H13.5L17 6.5V18.8A2.2 2.2 0 0 1 14.8 21H8.2A2.2 2.2 0 0 1 6 18.8V5.2A2.2 2.2 0 0 1 8.2 3Z" />
        <Rect {...p} x="8.5" y="8" width="6" height="4.5" rx="1" />
        <Line {...p} x1="8.5" y1="15.5" x2="14.5" y2="15.5" />
        <Line {...p} x1="8.5" y1="18" x2="12.5" y2="18" />
      </Svg>
    ),
    car: (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path {...p} d="M3.5 16.5v-4l1.8-4.6A2 2 0 0 1 7.15 6.6h9.7a2 2 0 0 1 1.85 1.3l1.8 4.6v4" />
        <Line {...p} x1="3.5" y1="12.7" x2="20.5" y2="12.7" />
        <Circle {...p} cx="7" cy="16.5" r="1.7" />
        <Circle {...p} cx="17" cy="16.5" r="1.7" />
      </Svg>
    ),
  };

  return icons[name] ?? null;
}
