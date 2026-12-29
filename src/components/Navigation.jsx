import React, { useState } from 'react';
import { Menu, Home, LayoutDashboard, Trophy, Target, LogOut, User, Moon, Sun, Shield, Lock, Crown, Briefcase, Monitor, Globe, ChevronsUpDown, Check, Megaphone, CirclePlay } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useAdmin } from '../contexts/AdminContext';
import { useAssistant } from '../contexts/AssistantContext';
import { useLiveMatch } from '../contexts/LiveMatchContext';
import { useLanguage } from '../contexts/LanguageContext';
import { LANGUAGES } from '../lib/languages';
import { useTheme } from '../contexts/ThemeContext';
import { useChristmasTheme } from '../hooks/useChristmasTheme';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AssistantLogo } from './assistant/AssistantLogo';
import { DeviceSettings } from './DeviceSettings';
import { PartnerStrip } from './shared/PartnerStrip';
import { SantaHat } from './shared/ChristmasDecor';
import logoIcon from '../assets/logo-icon-128.webp';
import { getUserDisplayName, getUserInitials } from '../utils/userDisplayName';

// Phone/tablet drawer rows: bigger text, icons and touch targets. Desktop
// (lg+) keeps the compact sidebar.
const DRAWER_ROW = 'max-lg:h-11 max-lg:gap-3 max-lg:text-base max-lg:[&>svg]:size-5';

// Two-tone icons: a grey line with a light fill, green on the open page. fill-opacity and not
// fill-current/20: its fallback on browsers without color-mix() is a solid blob.
const NAV_ROW = cn(
  DRAWER_ROW,
  '[&>svg]:fill-current [&>svg]:[fill-opacity:0.18] [&>svg]:text-muted-foreground hover:[&>svg]:text-current data-[state=open]:[&>svg]:text-current',
  'data-[active=true]:[&>svg]:text-sidebar-primary data-[active=true]:[&>svg]:[fill-opacity:0.3]',
);

// Top bar below 1024px. A labelled, full-size menu button: the bare 28px
// panel icon was too small for players to find the menu at all.
export function MobileHeader() {
  const { toggleSidebar, openMobile } = useSidebar();
  const { canUseAssistant, openAssistant } = useAssistant();
  const { t } = useLanguage();
  const isChristmas = useChristmasTheme();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/95 px-2 backdrop-blur lg:hidden">
      <Button variant="outline" className="h-11 gap-2 px-3 text-base" onClick={toggleSidebar} aria-expanded={openMobile}>
        <Menu className="size-6" />
        {t('navigation.menu')}
      </Button>
      {/* The assistant pill carries the same target, and two side by side leave no room on a phone. */}
      {!canUseAssistant && (
        <span className="relative shrink-0">
          <img src={logoIcon} alt="" className="size-8 rounded-lg object-cover" />
          {isChristmas && <SantaHat className="-top-3 -right-2 size-6 rotate-[18deg]" />}
        </span>
      )}
      <span className="text-lg font-semibold">DartLead</span>
      {canUseAssistant && (
        <Button
          variant="ghost"
          className="ml-auto h-10 gap-2 rounded-full border border-primary/50 bg-primary/10 pr-3 pl-1.5 font-semibold hover:bg-primary/20 max-[359px]:pr-1.5"
          aria-label={t('assistant.open')}
          onClick={openAssistant}
        >
          <AssistantLogo mode="intro" className="size-7" />
          {/* The header has no room for the label on the narrowest phones. */}
          <span className="max-[359px]:hidden">{t('assistant.headerLabel')}</span>
        </Button>
      )}
    </header>
  );
}

export function Navigation({ currentView, onViewChange, tournament }) {
  const { user, signOut } = useAuth();
  const { isAdmin, isManager, canManage } = useAdmin();
  const { boardNumber } = useLiveMatch();
  const { t, language, changeLanguage } = useLanguage();
  const { isDarkMode, toggleTheme } = useTheme();
  const isChristmas = useChristmasTheme();
  const { setOpenMobile, state: sidebarState } = useSidebar();
  const toggleLabel = sidebarState === 'collapsed' ? t('navigation.expandSidebar') : t('navigation.collapseSidebar');
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);

  const groups = [
    {
      label: t('navigation.home'),
      items: [
        // Signed in, "/" redirects to the dashboard, which has its own item below.
        ...(user ? [] : [{ id: '/', label: t('navigation.home'), icon: Home }]),
        { id: '/practice', label: t('navigation.practice'), icon: Target },
      ],
    },
    {
      label: t('navigation.tournaments'),
      items: [
        { id: '/dashboard', label: canManage ? t('dashboard.myDashboard') : t('navigation.dashboard'), icon: LayoutDashboard },
        { id: '/tournaments', label: t('navigation.tournaments'), icon: Trophy },
        { id: '/leagues', label: t('navigation.leagues'), icon: Crown },
      ],
    },
    ...((canManage || isAdmin) ? [{
      label: t('navigation.managerPanel'),
      items: [
        ...(canManage ? [{ id: '/manager', label: t('navigation.managerPanel'), icon: Briefcase }] : []),
        ...(isAdmin ? [{ id: '/admin', label: t('navigation.adminPanel'), icon: Shield }] : []),
      ],
    }] : []),
    // Here and not in the footer: the footer is fixed, and on small phones it would push the main links out of view.
    { label: t('news.title'), items: [
      { id: '/news', label: t('news.title'), icon: Megaphone },
      { id: '/guides', label: t('videos.eyebrow'), icon: CirclePlay },
    ] },
  ];

  const go = (view) => {
    onViewChange(view);
    setOpenMobile(false);
  };

  const handleSignOut = async () => {
    setOpenMobile(false);
    await signOut();
  };

  const openDeviceSettings = () => {
    setShowDeviceSettings(true);
    setOpenMobile(false);
  };

  const displayName = user ? (getUserDisplayName(user) || user?.email || t('common.user')) : '';
  const roleLabel = isAdmin ? t('common.roleAdmin') : (isManager ? t('common.roleManager') : null);

  return (
    <>
    <Sidebar collapsible="icon" mobileTitle={t('navigation.menu')}>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-1 py-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <span className="relative shrink-0">
            <img src={logoIcon} alt="DartLead" className="size-8 rounded-lg object-cover" />
            {isChristmas && <SantaHat className="-top-3 -right-2 size-6 rotate-[18deg]" />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold leading-tight">DartLead</span>
            {tournament && (
              <span className="truncate text-xs text-muted-foreground" title={tournament.name}>{tournament.name}</span>
            )}
          </div>
          {/* Desktop only (phones use the header trigger); stays visible when collapsed so it can expand again */}
          <SidebarTrigger
            className="hidden lg:flex"
            aria-label={toggleLabel}
            title={toggleLabel}
          />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = currentView === item.id;
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton isActive={active} tooltip={item.label} onClick={() => go(item.id)} className={NAV_ROW}>
                        <Icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={t('deviceSettings.title')} onClick={openDeviceSettings} className={NAV_ROW}>
              <Monitor />
              <span>{t('deviceSettings.title')}</span>
            </SidebarMenuButton>
            {boardNumber && <SidebarMenuBadge className="tabular-nums">{t('deviceSettings.board', 'Board')} {boardNumber}</SidebarMenuBadge>}
          </SidebarMenuItem>

          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton tooltip={LANGUAGES.find(l => l.code === language)?.name} className={NAV_ROW}>
                  <Globe />
                  <span>{LANGUAGES.find(l => l.code === language)?.name}</span>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="min-w-40">
                {LANGUAGES.map((lang) => (
                  <DropdownMenuItem key={lang.code} onClick={() => changeLanguage(lang.code)}>
                    <span className="flex-1">{lang.name}</span>
                    {lang.code === language && <Check className="size-4" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton tooltip={isDarkMode ? t('navigation.lightMode') : t('navigation.darkMode')} onClick={toggleTheme} className={NAV_ROW}>
              {isDarkMode ? <Sun /> : <Moon />}
              <span>{isDarkMode ? t('navigation.lightMode') : t('navigation.darkMode')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton tooltip={t('navigation.privacy')} isActive={currentView === '/privacy'} onClick={() => go('/privacy')} className={cn('text-muted-foreground', NAV_ROW)}>
              <Lock />
              <span>{t('navigation.privacy')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <PartnerStrip variant="sidebar" />

          <SidebarMenuItem>
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton size="lg" tooltip={displayName} className="data-[state=open]:bg-sidebar-accent">
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg text-xs font-semibold">{getUserInitials(user)}</AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">{displayName}</span>
                      {roleLabel && <span className="truncate text-xs text-muted-foreground">{roleLabel}</span>}
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="min-w-56">
                  <DropdownMenuLabel className="flex items-center gap-2 font-normal">
                    <span className="truncate">{displayName}</span>
                    {roleLabel && <Badge variant="secondary">{roleLabel}</Badge>}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => go('/my-profile')}>
                    <User />
                    {t('navigation.myProfile')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                    <LogOut />
                    {t('navigation.logout')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <SidebarMenuButton
                tooltip={t('navigation.login')}
                onClick={() => go('/login')}
                className={cn('bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground', DRAWER_ROW)}
              >
                <User />
                <span>{t('navigation.login')}</span>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
    {/* Outside the Sidebar: below 1024px its content is a drawer that unmounts when it closes, taking the dialog with it. */}
    <DeviceSettings isOpen={showDeviceSettings} onClose={() => setShowDeviceSettings(false)} />
    </>
  );
}
