import React, { useContext } from 'react';
import { useTheme } from '@contexts/ThemeContext';
import { ButtonContext } from './Button';
import * as Icons from 'react-icons/fi'; // Feather icons
import * as MdIcons from 'react-icons/md'; // Material Design icons
import * as HiIcons from 'react-icons/hi'; // Heroicons
import * as FaIcons from 'react-icons/fa'; // Font Awesome icons
import * as GrIcons from 'react-icons/gr';
import * as TbIcons from 'react-icons/tb';
import { LAYERS as PACK_LAYERS, paint } from './duotone';

// Mollama's own mark: two llama heads seen from the side, one a step behind the other. Each is two colours, its wool
// and its face, and the second wears the first one's colours the other way round. A thin edge in the page's colour
// keeps the one in front clear of the one behind.
const llamaHead = (wool, face) => [
    `<path fill="${face}" d="M6.9 4.9C7.4 3 8.3 1.6 9.4 1c.2 1.6-.3 3.2-1.2 4.4z"/>`,
    `<path fill="${wool}" d="M1.5 18C1.2 14 1.6 11 2.6 8.6 3 6.4 4.4 4.9 6.4 4.6c1.2-.1 2.2.4 2.8 1.2L9 7.2c-1.4.2-2.4 1.2-2.5 2.6-.1 1.6.7 2.6 1.8 3.1.3 1.7.9 3.5 1.5 5.1z"/>`,
    `<path fill="${wool}" d="M4.6 5.4C4.2 3.2 4.6 1.3 5.6.4 6.7 1.4 7 3.4 6.5 5z"/>`,
    `<path fill="${wool}" d="M2.8 8.2 1 9.5l1.3.9L.6 11.9l1.4.8L.4 14.5l1.5.7L.6 17.2l1 .8h2z"/>`,
    `<path fill="${face}" d="M6.5 9.8C6.6 8.4 7.6 7.4 9 7.2c1.2.1 2.6 1 3.6 2 .6.6.6 1.7 0 2.2-1 .8-2.7 1.6-4.3 1.5-1.1-.5-1.9-1.5-1.8-3.1z"/>`,
    `<circle fill="${wool}" cx="9.3" cy="9.5" r="0.55"/>`,
    `<path fill="none" stroke="${wool}" stroke-width="0.5" stroke-linecap="round" d="M8.5 8.9q.9-.5 1.7.1M11.5 11.7q.7.3 1.2-.4"/>`
].join('');
const LLAMA_FIRST = 'currentColor';
const LLAMA_EDGE = 'var(--background-color)';
const LLAMA_SECOND = 'var(--dt-secondary-color, var(--secondary-color))';
const OWN = {
    llamas: {
        body: '',
        outline: `<g stroke="none"><g transform="translate(10.2 2.6) scale(0.94)">${llamaHead(LLAMA_SECOND, LLAMA_FIRST)}</g><g transform="translate(1.6 4)"><g stroke="var(--background-color)" stroke-width="1.3" stroke-linejoin="round">${llamaHead(LLAMA_EDGE, LLAMA_EDGE)}</g>${llamaHead(LLAMA_FIRST, LLAMA_SECOND)}</g></g>`,
        detail: ''
    }
};
const LAYERS = { ...PACK_LAYERS, ...OWN };

// App logos, named one by one so only these are bundled.
import { SiNotion, SiAtlassian, SiAirtable, SiCoda, SiLinear, SiClickup, SiTrello, SiTodoist, SiGithub, SiGitlab, SiSentry, SiNetlify, SiCloudflare, SiSupabase, SiNeon, SiPosthog, SiUpstash, SiMiro, SiWebflow, SiWix, SiWordpress, SiCalendly, SiStripe, SiHuggingface, SiZapier, SiMake, SiBlender, SiGooglechrome, SiDocker, SiXcode, SiGit, SiGodotengine, SiFreecad, SiModelcontextprotocol, SiOllama, SiAnthropic, SiGooglegemini, SiX, SiMistralai, SiOpenrouter, SiDeepseek } from 'react-icons/si';

const BrandIcons = { SiNotion, SiAtlassian, SiAirtable, SiCoda, SiLinear, SiClickup, SiTrello, SiTodoist, SiGithub, SiGitlab, SiSentry, SiNetlify, SiCloudflare, SiSupabase, SiNeon, SiPosthog, SiUpstash, SiMiro, SiWebflow, SiWix, SiWordpress, SiCalendly, SiStripe, SiHuggingface, SiZapier, SiMake, SiBlender, SiGooglechrome, SiDocker, SiXcode, SiGit, SiGodotengine, SiFreecad, SiModelcontextprotocol, SiOllama, SiAnthropic, SiGooglegemini, SiX, SiMistralai, SiOpenrouter, SiDeepseek };

const PACK = {
    FiCheck: 'check', FiCode: 'code', FiTrash2: 'trash', FiTrash: 'trash', FiPlus: 'plus', FiFileText: 'file-text', FiGrid: 'grid', FiFolder: 'folder', FiImage: 'image', FiSearch: 'search',
    FiHardDrive: 'hard-drive', FiSettings: 'settings', FiChevronRight: 'chevron-right', FiBox: 'package', FiChevronDown: 'chevron-down', FiAlertTriangle: 'warning', FiSave: 'save',
    FiRefreshCw: 'refresh', FiDownload: 'download', FiCopy: 'copy', FiLock: 'lock', FiEdit2: 'edit', FiEdit3: 'edit', FiEdit: 'edit', FiMonitor: 'monitor', FiCpu: 'cpu', FiRotateCw: 'refresh', FiRotateCcw: 'undo',
    FiMusic: 'music', FiCheckCircle: 'check-circle', FiArrowRight: 'arrow-right', FiUsers: 'users', FiPlay: 'play', FiInfo: 'info', FiEye: 'eye', FiAlertCircle: 'alert-circle',
    FiMessageSquare: 'chat', FiMessageCircle: 'chat', FiFile: 'file', FiCheckSquare: 'check-square', FiArchive: 'archive', FiZap: 'zap', FiVideo: 'video', FiSquare: 'square', FiMinus: 'minus',
    FiShield: 'shield', FiLoader: 'loader', FaSpinner: 'loader', FiLayers: 'layers', FiDroplet: 'droplet', FiColumns: 'columns', FiMaximize: 'maximize', FiMaximize2: 'maximize', FiHome: 'home',
    FiClock: 'clock', FiChevronLeft: 'chevron-left', FiPenTool: 'pen', FiPause: 'pause', FiLink: 'link', FiDatabase: 'database', FiSlash: 'slash', FiList: 'list', FiXCircle: 'x-circle',
    FiUserCheck: 'user-check', FiType: 'type', FiShare2: 'share', FiGitMerge: 'git-merge', FiCamera: 'camera', FiUserPlus: 'user-plus', FiStar: 'star', FiLayout: 'layout',
    FiHelpCircle: 'help-circle', FiArrowLeft: 'arrow-left', FiActivity: 'activity', FiTerminal: 'terminal', FiTarget: 'target', FiCrosshair: 'target', FiSun: 'sun', FiMail: 'mail', FiLogOut: 'log-out',
    FiKey: 'key', FiGlobe: 'globe', FiGitBranch: 'git-branch', FiFilter: 'filter', FiFilm: 'film', FiCloud: 'cloud', FiBarChart2: 'bar-chart', FiBarChart3: 'bar-chart', FiZoomOut: 'zoom-out', FiZoomIn: 'zoom-in',
    FiVolumeX: 'volume-off', FiVolume2: 'volume', FiVolume1: 'volume', FiUser: 'user', FiUpload: 'upload', FiTool: 'wrench', FiPlusSquare: 'plus-square', FiMinusSquare: 'minus-square', FiMap: 'map',
    FiEyeOff: 'eye-off', FiCircle: 'circle', FiChevronsRight: 'chevrons-right', FiChevronsLeft: 'chevrons-left', FiChevronsUp: 'chevrons-up', FiChevronsDown: 'chevrons-down',
    FiBold: 'bold', FiItalic: 'italic', FiUnderline: 'underline', FiBell: 'bell', FiSend: 'send', FiPackage: 'package', FiMoon: 'moon', FiMenu: 'menu', FiCreditCard: 'credit-card',
    FiArrowDown: 'arrow-down', FiArrowUp: 'arrow-up', FiRepeat: 'repeat', FiMoreHorizontal: 'more-horizontal', FiMoreVertical: 'more-vertical', FiLogIn: 'log-in', FiHeart: 'heart', FiHash: 'hash',
    FiChevronUp: 'chevron-up', FiCalendar: 'calendar', FiBookmark: 'bookmark', FiBookOpen: 'book-open', FiBook: 'book', FiAlertOctagon: 'octagon-alert', FiOctagon: 'octagon', FiTriangle: 'triangle',
    FiHexagon: 'hexagon', FiWind: 'wind', FiMove: 'move', FiMinimize2: 'minimize', FiMinimize: 'minimize', FiMicOff: 'microphone-off', FiMic: 'microphone', FiFolderPlus: 'folder-plus',
    FiExternalLink: 'external-link', FiCornerUpRight: 'redo', FiCornerUpLeft: 'undo', FiCornerDownRight: 'corner-down-right', FiBriefcase: 'briefcase', FiAward: 'medal',
    FiAlignLeft: 'align-left', FiAlignRight: 'align-right', FiAlignCenter: 'align-center', FiAlignJustify: 'align-justify', FiUploadCloud: 'cloud-upload', FiDownloadCloud: 'cloud-download',
    FiTag: 'tag', FiSkipForward: 'skip-forward', FiShieldOff: 'shield-off', FiPower: 'power', FiPaperclip: 'attachment', FiHeadphones: 'headphones', FiFilePlus: 'file-plus', FiWifiOff: 'wifi-off',
    FiWifi: 'wifi', FiTrendingUp: 'trending-up', FiSliders: 'sliders', FiPieChart: 'pie-chart', FiMousePointer: 'pointer', FiCompass: 'compass',
    FaSignInAlt: 'log-in', FaSearch: 'search', FaLock: 'lock', FaUserPlus: 'user-plus', FaUser: 'user', FaKey: 'key', FaEnvelope: 'mail', FaArrowLeft: 'arrow-left', FaCheckCircle: 'check-circle',
    FaShieldAlt: 'shield', FaTimesCircle: 'x-circle', FaPaperPlane: 'send', FaHeart: 'heart', FaAt: 'at-sign', FaTimes: 'close', FaPaintBrush: 'brush', FaInfoCircle: 'info', FaDumbbell: 'dumbbell',
    FaClock: 'clock', FaCircle: 'circle solid', FaUserCheck: 'user-check', MdSettings: 'settings', MdVerticalDistribute: 'distribute-vertical', MdHorizontalDistribute: 'distribute-horizontal',
    MdAlignVerticalTop: 'align-edge-top', MdAlignHorizontalLeft: 'align-edge-left', MdSupportAgent: 'headset', HiUser: 'user', TbImageInPicture: 'image'
};

// Where an icon sits decides its look when the icon is given none: the first selector that holds an ancestor wins.
// Look words: thin/regular/thick, twotone, fill, whisper, offset, bulk, solid, invert, swap-colors. Tune here, never in pages.
const PLACES = [
    ['.nav-menu', 'regular fill invert'], // the navigation menu: a strong tint with the lines cut out
    ['.floating-action-button, .fab-container, .fab-actions-group', 'regular twotone offset', 2], // floating buttons and their helpers: two tones in the theme's primary and secondary, the tint shifted by 2
    ['.page-rail', 'regular solid'], // the section rails: weighty
    ['.input-icon, .input-password-toggle, .select-container', 'regular fill whisper'], // inputs: light
    ['.button', 'regular fill whisper'], // small icons in buttons and text: light, still readable at 12 to 16px
    ['.notification', 'thick fill'], // toasts
    ['.tree-view-empty, .empty-state, .page-empty', 'thin fill offset swap-colors'], // empty states: large and loud
    ['.page-header', 'regular bulk offset'], // page headings: bold, shifted tint
    ['.card', 'regular twotone fill'], // cards: light details on a tint
    ['.tree-view, .data-table, table, [role="list"], [role="listbox"], [role="menu"]', 'thin twotone offset'], // lists and trees
    ['.genie-container', 'regular twotone offset'] // popovers
];
// A Feather icon that had no frame is drawn without the pack's frame (a rounded square or circle behind a lone sign).
const FRAMES = ['<rect x="3" y="3" width="18" height="18" rx="5"/>', '<circle cx="12" cy="12" r="9"/>', '<circle cx="12" cy="12" r="9.5"/>'];
const FALLBACK = { small: 'regular fill', large: 'thin fill offset' };

// Get icon component from libraries
const getIcon = (iconName) => {
    // Try each library in order
    return Icons[iconName] ||
        MdIcons[iconName] ||
        HiIcons[iconName] ||
        FaIcons[iconName] ||
        GrIcons[iconName] ||
        TbIcons[iconName] ||
        BrandIcons[iconName] ||
        Icons.FiHelpCircle; // fallback
};

/**
 * Icon - Themed icon component
 * Draws the duotone pack's icons (name="trash", or a react-icons name the pack replaces, name="FiTrash2");
 * a name with no pack icon (brand logos and the rest) falls back to react-icons.
 *
 * Usage examples:
 * <Icon name="home" look="thick bulk" />  // pack icon; look words: thin/regular/thick twotone fill whisper offset bulk solid invert swap-colors
 * <Icon name="FiHome" />                  // same pack icon, by its old name
 * <Icon name="MdSettings" />             // Material Design Settings icon
 * <Icon name="HiUser" />                 // Heroicons User icon
 * <Icon name="FaSpinner" />              // Font Awesome Spinner icon
 */
export const Icon = ({
    name = 'FiHelpCircle',
    color = 'primary', // a pair of tones by one name: 'primary' (primary + secondary), 'secondary' (the reverse), 'tertiary', 'success', 'warning', 'error' (each with its accent), 'text', 'neutral', 'muted', 'contrast' (on a filled background)
    size, // 'xs', 'sm', 'md', 'lg', 'xl', '2xl' - defaults to 'md' or inherits from ButtonContext
    className = '',
    hover = false,
    clickable = false,
    onClick,
    style = {},
    width = null, // Width value (e.g., '1.5rem', '24px')
    height = null, // Height value (e.g., '1.5rem', '24px')
    minWidth = null, // Minimum width
    minHeight = null, // Minimum height
    maxWidth = null, // Maximum width
    maxHeight = null, // Maximum height
    marginTop = null, // Margin top: 'none', 'xs', 'sm', 'md', 'lg', 'xl' or custom value
    marginBottom = null, // Margin bottom: 'none', 'xs', 'sm', 'md', 'lg', 'xl' or custom value
    look = '', // Words that combine into a look for pack icons (default: fill, with a little offset on larger standalone icons)
    theme = null, // Optional theme override
    justifySelf = null, // CSS justify-self property: 'auto', 'start', 'end', 'center', 'stretch'
    ...props
}) => {
    const {currentTheme: globalTheme} = useTheme();
    const effectiveTheme = useTheme();
    const buttonContext = useContext(ButtonContext);

    // Determine effective size: prop > context > default
    const effectiveSize = size || buttonContext?.size || 'md';

    // Use theme prop if provided, otherwise use effective theme from context
    const iconTheme = theme || effectiveTheme.currentTheme;

    const [packName, ...packLook] = (PACK[name] || (LAYERS[name] ? name : '')).split(' ');
    const IconComponent = packName ? null : getIcon(name);
    // No look given: the one for the place the icon sits (found once it is on the page), else by size.
    const [place, setPlace] = React.useState('');
    const [shift, setShift] = React.useState(1.5);
    const ref = React.useRef(null);
    React.useLayoutEffect(() => {
        const found = PLACES.find(([selector]) => ref.current?.closest(selector));
        setPlace(found ? found[1] : '');
        setShift(found?.[2] ?? 1.5);
    }, []);
    const frameless = !!PACK[name] && FRAMES.includes(LAYERS[packName]?.body) && !LAYERS[packName].outline.includes(LAYERS[packName].body);
    const fallback = !buttonContext && ['lg', 'xl', '2xl'].includes(effectiveSize) ? FALLBACK.large : FALLBACK.small;
    const html = React.useMemo(() => (packName ? paint(frameless ? { ...LAYERS[packName], body: '' } : LAYERS[packName], { look: [...packLook, look || place || fallback].join(' '), offset: shift }) : ''), [packName, look, place, shift, fallback, frameless]);

    // Helper function to build style object
    const getIconStyle = () => {
        const iconStyle = { ...style };

        // Sizing
        if (width !== null) iconStyle.width = width;
        if (height !== null) iconStyle.height = height;
        if (minWidth !== null) iconStyle.minWidth = minWidth;
        if (minHeight !== null) iconStyle.minHeight = minHeight;
        if (maxWidth !== null) iconStyle.maxWidth = maxWidth;
        if (maxHeight !== null) iconStyle.maxHeight = maxHeight;

        // Margins
        if (marginTop !== null) {
            if (marginTop === 'none') {
                iconStyle.marginTop = '0';
            } else if (['xs', 'sm', 'md', 'lg', 'xl'].includes(marginTop)) {
                iconStyle.marginTop = `var(--spacing-${marginTop})`;
            } else {
                iconStyle.marginTop = marginTop;
            }
        }

        if (marginBottom !== null) {
            if (marginBottom === 'none') {
                iconStyle.marginBottom = '0';
            } else if (['xs', 'sm', 'md', 'lg', 'xl'].includes(marginBottom)) {
                iconStyle.marginBottom = `var(--spacing-${marginBottom})`;
            } else {
                iconStyle.marginBottom = marginBottom;
            }
        }

        if (justifySelf !== null) iconStyle.justifySelf = justifySelf;

        return iconStyle;
    };

    const getJustifySelfClass = () => {
        if (justifySelf) {
            return `justify-self-${justifySelf}`;
        }
        return '';
    };

    // Build class names
    const classes = ['themed-icon', `icon-${color}`, `icon-${effectiveSize}`, packName && 'icon-pack', /^Si[A-Z]/.test(name) && 'icon-brand', hover && 'icon-hover', clickable && 'icon-clickable', getJustifySelfClass(), className].filter(Boolean).join(' ');

    if (packName) {
        return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="1.5 1.5 21 21" width="1em" height="1em" overflow="visible" aria-hidden="true" className={classes} onClick={onClick} style={getIconStyle()} {...props} dangerouslySetInnerHTML={{ __html: html }} />;
    }

    return (
        <IconComponent
            className={classes}
            onClick={onClick}
            style={getIconStyle()}
            {...props}
        />
    );
};

export default Icon;
