// Les écrans et le menu nomment leurs icônes comme la librairie de maquettes wf ; elles sont dessinées
// avec celles d'Ant Design. Un nom inconnu a un repli discret : jamais de trou dans l'interface.
import {
  AlertOutlined, ApartmentOutlined, AppstoreOutlined, ArrowDownOutlined, ArrowLeftOutlined, ArrowRightOutlined, ArrowUpOutlined,
  BankOutlined, BarChartOutlined, BellOutlined, BookOutlined, BorderOutlined, CalendarOutlined, CameraOutlined, CarOutlined,
  CheckCircleOutlined, CheckOutlined, ClockCircleOutlined, CloseCircleOutlined, CloseOutlined, CloudOutlined, CodeOutlined,
  CommentOutlined, CopyOutlined, CreditCardOutlined, DashboardOutlined, DatabaseOutlined, DeleteOutlined, DollarOutlined,
  DownloadOutlined, DownOutlined, EditOutlined, EllipsisOutlined, EnvironmentOutlined, ExclamationCircleOutlined, ExportOutlined,
  EyeInvisibleOutlined, EyeOutlined, FileOutlined, FileTextOutlined, FilterOutlined, FlagOutlined, FolderOutlined, GiftOutlined,
  GlobalOutlined, HeartOutlined, HistoryOutlined, HomeOutlined, InboxOutlined, InfoCircleOutlined, KeyOutlined, LeftOutlined,
  LineChartOutlined, LinkOutlined, LockOutlined, LoginOutlined, LogoutOutlined, MailOutlined, MenuOutlined, MessageOutlined,
  MinusOutlined, PaperClipOutlined, PhoneOutlined, PictureOutlined, PieChartOutlined, PlayCircleOutlined, PlusOutlined,
  PrinterOutlined, QuestionCircleOutlined, ReloadOutlined, RightOutlined, SafetyOutlined, SaveOutlined, SearchOutlined, SendOutlined,
  SettingOutlined, ShareAltOutlined, ShopOutlined, ShoppingCartOutlined, SortAscendingOutlined, StarOutlined, SyncOutlined,
  TableOutlined, TagOutlined, TagsOutlined, TeamOutlined, ThunderboltOutlined, ToolOutlined, TrophyOutlined, UnlockOutlined,
  UnorderedListOutlined, UploadOutlined, UpOutlined, UserAddOutlined, UserOutlined, VideoCameraOutlined, WalletOutlined, WarningOutlined,
} from '@ant-design/icons';
import type { ComponentType, ReactNode } from 'react';

type Icone = ComponentType<{ className?: string; style?: React.CSSProperties }>;

const ICONES: Record<string, Icone> = {
  alert: AlertOutlined, 'alert-circle': ExclamationCircleOutlined, 'alert-triangle': WarningOutlined, warning: WarningOutlined,
  apps: AppstoreOutlined, grid: AppstoreOutlined, archive: InboxOutlined, inbox: InboxOutlined,
  'arrow-down': ArrowDownOutlined, 'arrow-left': ArrowLeftOutlined, 'arrow-right': ArrowRightOutlined, 'arrow-up': ArrowUpOutlined,
  back: ArrowLeftOutlined, bank: BankOutlined, bell: BellOutlined, book: BookOutlined, bookmark: BookOutlined,
  box: GiftOutlined, package: GiftOutlined, briefcase: WalletOutlined, building: BankOutlined, home: HomeOutlined,
  calendar: CalendarOutlined, camera: CameraOutlined, car: CarOutlined, truck: CarOutlined,
  chart: BarChartOutlined, 'bar-chart': BarChartOutlined, 'line-chart': LineChartOutlined, 'pie-chart': PieChartOutlined, trend: LineChartOutlined,
  check: CheckOutlined, 'check-circle': CheckCircleOutlined, 'chevron-down': DownOutlined, 'chevron-left': LeftOutlined,
  'chevron-right': RightOutlined, 'chevron-up': UpOutlined, clock: ClockCircleOutlined, time: ClockCircleOutlined,
  close: CloseOutlined, x: CloseOutlined, 'x-circle': CloseCircleOutlined, cloud: CloudOutlined, code: CodeOutlined,
  comment: CommentOutlined, chat: MessageOutlined, message: MessageOutlined, copy: CopyOutlined, 'credit-card': CreditCardOutlined,
  dashboard: DashboardOutlined, gauge: DashboardOutlined, database: DatabaseOutlined, delete: DeleteOutlined, trash: DeleteOutlined,
  dollar: DollarOutlined, money: DollarOutlined, coins: DollarOutlined, download: DownloadOutlined, upload: UploadOutlined,
  edit: EditOutlined, pencil: EditOutlined, more: EllipsisOutlined, dots: EllipsisOutlined, export: ExportOutlined,
  eye: EyeOutlined, 'eye-off': EyeInvisibleOutlined, file: FileOutlined, 'file-text': FileTextOutlined, document: FileTextOutlined,
  filter: FilterOutlined, flag: FlagOutlined, folder: FolderOutlined, globe: GlobalOutlined, heart: HeartOutlined,
  history: HistoryOutlined, image: PictureOutlined, info: InfoCircleOutlined, key: KeyOutlined, link: LinkOutlined,
  list: UnorderedListOutlined, lock: LockOutlined, unlock: UnlockOutlined, login: LoginOutlined, logout: LogoutOutlined,
  mail: MailOutlined, email: MailOutlined, map: EnvironmentOutlined, pin: EnvironmentOutlined, location: EnvironmentOutlined,
  menu: MenuOutlined, minus: MinusOutlined, paperclip: PaperClipOutlined, attachment: PaperClipOutlined, phone: PhoneOutlined,
  play: PlayCircleOutlined, plus: PlusOutlined, add: PlusOutlined, print: PrinterOutlined, printer: PrinterOutlined,
  help: QuestionCircleOutlined, question: QuestionCircleOutlined, refresh: ReloadOutlined, reload: ReloadOutlined, sync: SyncOutlined,
  shield: SafetyOutlined, save: SaveOutlined, search: SearchOutlined, send: SendOutlined, settings: SettingOutlined, gear: SettingOutlined,
  share: ShareAltOutlined, shop: ShopOutlined, store: ShopOutlined, 'shopping-cart': ShoppingCartOutlined, cart: ShoppingCartOutlined,
  sort: SortAscendingOutlined, star: StarOutlined, table: TableOutlined, tag: TagOutlined, tags: TagsOutlined,
  team: TeamOutlined, users: TeamOutlined, group: TeamOutlined, user: UserOutlined, 'user-plus': UserAddOutlined,
  zap: ThunderboltOutlined, bolt: ThunderboltOutlined, tool: ToolOutlined, wrench: ToolOutlined, trophy: TrophyOutlined, award: TrophyOutlined,
  video: VideoCameraOutlined, wallet: WalletOutlined, tree: ApartmentOutlined, org: ApartmentOutlined, sitemap: ApartmentOutlined,
};

/** Une icône d'Ant Design existe-t-elle pour ce nom de wf ? */
export const iconeConnue = (nom: string | null | undefined): boolean => Boolean(nom && ICONES[nom.toLowerCase()]);

/** Icône d'un nom de wf, décorative (le libellé voisin dit la même chose) ; repli : un carré discret (ou rien si `repli` est faux). */
export function icone(nom: string | null | undefined, repli = true): ReactNode {
  if (!nom) return null;
  const Trouvee = ICONES[nom.toLowerCase()];
  if (Trouvee) return <Trouvee aria-hidden />;
  return repli ? <BorderOutlined aria-hidden className="df-icone-inconnue" /> : null;
}
