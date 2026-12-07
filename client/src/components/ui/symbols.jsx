import { Icon } from './Icon.jsx';

/**
 * Stage 20: drop-in Material Symbols replacements for the lucide-react icons the app used. Same names and props
 * (`size`, `className`, `aria-hidden`), so a file switches by changing only its import:
 *   import { X, Check } from 'lucide-react'   →   import { X, Check } from '../../components/ui/symbols.jsx'
 * A Tailwind `size-N` class sets the glyph size as well as the box (the root font size is 14px, so size-4 = 14px).
 * Add a name here when a page needs one that is missing (lucide-react was removed in 20Z, 7 Dec 2026).
 */

const ROOT_PX = 14;
const DEFAULT_PX = 16;

function sizeFrom(size, className = '') {
  if (typeof size === 'number') return size;
  const px = /(?:^|\s)size-\[(\d+(?:\.\d+)?)px\]/.exec(className);
  if (px) return Number(px[1]);
  const step = /(?:^|\s)size-(\d+(?:\.\d+)?)(?:\s|$)/.exec(className);
  if (step) return Math.round(Number(step[1]) * 0.25 * ROOT_PX);
  return DEFAULT_PX;
}

function make(name) {
  function Symbol({ size, className = '', fill = false, 'aria-label': label }) {
    return <Icon name={name} size={sizeFrom(size, className)} fill={fill} label={label} className={className} />;
  }
  Symbol.displayName = `Symbol(${name})`;
  return Symbol;
}

// Arrows and chevrons
export const ArrowLeft = make('arrow_back');
export const ArrowRight = make('arrow_forward');
export const ArrowUp = make('arrow_upward');
export const ArrowDown = make('arrow_downward');
export const ArrowUpDown = make('swap_vert');
export const ArrowUpRight = make('north_east');
export const ArrowDownRight = make('south_east');
export const ArrowLeftRight = make('swap_horiz');
export const ChevronDown = make('expand_more');
export const ChevronUp = make('expand_less');
export const ChevronLeft = make('chevron_left');
export const ChevronRight = make('chevron_right');
export const CornerDownLeft = make('keyboard_return');
// Status
export const Check = make('check');
export const CircleCheck = make('check_circle');
export const CircleAlert = make('error');
export const TriangleAlert = make('warning');
export const Info = make('info');
export const X = make('close');
export const Lock = make('lock');
export const LoaderCircle = make('progress_activity');
// Actions and objects
export const Search = make('search');
export const Eye = make('visibility');
export const EyeOff = make('visibility_off');
export const Download = make('download');
export const Paperclip = make('attach_file');
export const FileText = make('description');
export const FileImage = make('image');
export const Trash2 = make('delete');
export const Columns3 = make('view_column');
export const Rows3 = make('table_rows');
export const Pause = make('pause');
export const Play = make('play_arrow');
export const LogOut = make('logout');
export const Menu = make('menu');
export const PanelLeftClose = make('left_panel_close');
export const PanelLeftOpen = make('left_panel_open');
export const CircleX = make('cancel');
export const CircleHelp = make('help');
// Menu and page icons (layout/navItems.js and pages)
export const Activity = make('monitor_heart');
export const Banknote = make('payments');
export const Building = make('apartment');
export const Building2 = make('domain');
export const DoorOpen = make('door_open');
export const MessageCircleQuestion = make('contact_support');
export const FileClock = make('history_edu');
export const Workflow = make('account_tree');
export const Send = make('send');
export const CheckCheck = make('done_all');
export const ClipboardList = make('assignment');
export const HandCoins = make('volunteer_activism');
export const Calculator = make('calculate');
export const Gavel = make('gavel');
export const Layers = make('layers');
export const BarChart3 = make('bar_chart');
export const Bell = make('notifications');
export const BellRing = make('notifications_active');
export const CalendarDays = make('calendar_month');
export const CalendarHeart = make('event_available');
export const Clock = make('schedule');
export const CalendarRange = make('date_range');
export const Timer = make('timer');
export const FileSpreadsheet = make('table_view');
export const Cog = make('settings');
export const Palmtree = make('beach_access');
export const Wallet = make('account_balance_wallet');
export const Settings2 = make('tune');
export const CheckSquare = make('check_box');
export const CalendarSearch = make('event_note');
export const Fingerprint = make('fingerprint');
export const HeartPulse = make('ecg_heart');
export const FileBarChart2 = make('analytics');
export const FileBarChart = make('summarize');
export const Scale = make('balance');
export const UserCog = make('manage_accounts');
export const Blocks = make('widgets');
export const CalendarCheck = make('event_available');
export const CalendarCog = make('edit_calendar');
export const FolderKanban = make('view_kanban');
export const House = make('home');
export const KeyRound = make('key');
export const Mail = make('mail');
export const MailCheck = make('mark_email_read');
export const ListChecks = make('checklist');
export const MonitorCog = make('settings_applications');
export const MonitorSmartphone = make('devices');
export const NotebookPen = make('edit_note');
export const Network = make('lan');
export const Palette = make('palette');
export const ScrollText = make('receipt_long');
export const ShieldCheck = make('verified_user');
export const Smartphone = make('mobile');
export const SlidersHorizontal = make('tune');
export const UserRound = make('person');
export const Users = make('group');
export const AlarmClock = make('alarm');
export const CalendarX = make('event_busy');
export const Inbox = make('inbox');
export const Plane = make('flight_takeoff');
export const UserCheck = make('how_to_reg');
export const CircleCheckBig = make('task_alt');
export const TrendingUp = make('trending_up');
export const CalendarClock = make('pending_actions');
export const Flag = make('flag');
export const SearchX = make('search_off');
export const PartyPopper = make('celebration');
export const UserX = make('person_off');
export const TableProperties = make('table_chart');
export const Archive = make('archive');
export const ArchiveRestore = make('unarchive');
export const CalendarPlus = make('calendar_add_on');
export const ClipboardCheck = make('assignment_turned_in');
export const FolderPlus = make('create_new_folder');
export const FolderTree = make('account_tree');
export const Gauge = make('speed');
export const History = make('history');
export const LayoutGrid = make('grid_view');
export const ListPlus = make('playlist_add');
export const ListTodo = make('checklist');
export const MessageSquare = make('chat');
export const MessageSquareWarning = make('chat_error');
export const Newspaper = make('newspaper');
export const Pencil = make('edit');
export const Plus = make('add');
export const Printer = make('print');
export const RefreshCw = make('refresh');
export const RotateCcw = make('undo');
export const Save = make('save');
export const Table2 = make('table');
export const ThumbsDown = make('thumb_down');
export const UserMinus = make('person_remove');
export const UserPlus = make('person_add');
export const UserRoundCog = make('manage_accounts');
export const UsersRound = make('group');
export const CalendarCheck2 = make('event_available');
export const CheckCircle2 = make('check_circle');
export const CircleDashed = make('radio_button_unchecked');
export const Coins = make('toll');
export const Copy = make('content_copy');
export const FileQuestion = make('help_center');
export const FlaskConical = make('science');
export const Globe2 = make('public');
export const ImageUp = make('add_photo_alternate');
export const ListFilter = make('filter_list');
export const ListRestart = make('restart_alt');
export const LockOpen = make('lock_open');
export const PlusCircle = make('add_circle');
export const Server = make('dns');
export const ShieldOff = make('remove_moderator');
export const Star = make('star');
export const SunMedium = make('wb_sunny');
export const Tags = make('sell');
export const Upload = make('upload');
export const XCircle = make('cancel');
export const AlertTriangle = make('warning');
export const Ban = make('block');
export const BellOff = make('notifications_off');
export const BriefcaseBusiness = make('work');
export const Clock3 = make('schedule');
export const Component = make('extension');
export const Crown = make('workspace_premium');
export const Database = make('database');
export const FileUp = make('upload_file');
export const Flame = make('local_fire_department');
export const Hand = make('back_hand');
export const HeartHandshake = make('handshake');
export const IdCard = make('badge');
export const Landmark = make('account_balance');
export const LayoutPanelTop = make('web');
export const LockKeyhole = make('lock');
export const LogIn = make('login');
export const Monitor = make('desktop_windows');
export const PauseCircle = make('pause_circle');
export const PlayCircle = make('play_circle');
export const Power = make('power_settings_new');
export const Receipt = make('receipt');
export const ReceiptText = make('receipt_long');
export const Reply = make('reply');
export const RotateCw = make('redo');
export const ServerCrash = make('cloud_off');
export const Shapes = make('category');
export const ShieldAlert = make('gpp_maybe');
export const Siren = make('emergency');
export const SquareMousePointer = make('ads_click');
export const Target = make('target');
export const TimerOff = make('timer_off');
export const Type = make('title');
export const Undo2 = make('undo');
export const UserRoundCheck = make('how_to_reg');
export const Waves = make('waves');
