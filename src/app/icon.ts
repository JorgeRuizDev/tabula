// The icons of the app, by name, so that each one only adds its own path to the bundle.
// A template writes <font-awesome-icon icon="name" /> (or :icon="['far', 'name']" for an outline); a new
// one goes here first. The icons are Font Awesome's, drawn by a component of a few lines instead of its
// runtime, which is a tenth of what the library page loads.
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { defineComponent, h, type PropType } from "vue";
import { faStar as faStarOutline } from "@fortawesome/free-regular-svg-icons";
import {
    faArrowLeft,
    faArrowRightArrowLeft,
    faArrowRightFromBracket,
    faArrowRightToBracket,
    faArrowUpFromBracket,
    faBackward,
    faBackwardFast,
    faBackwardStep,
    faCheck,
    faChevronDown,
    faChevronLeft,
    faChevronRight,
    faChevronUp,
    faCircleQuestion,
    faClock,
    faClockRotateLeft,
    faClone,
    faComment,
    faDrum,
    faEllipsis,
    faEllipsisVertical,
    faFile,
    faFileArrowUp,
    faFolder,
    faForward,
    faForwardFast,
    faGamepad,
    faGaugeSimple,
    faGear,
    faGrip,
    faGuitar,
    faHand,
    faHandPointUp,
    faHeadphones,
    faList,
    faLocationCrosshairs,
    faMagnifyingGlass,
    faMicrophone,
    faMusic,
    faPause,
    faPen,
    faPlay,
    faPlus,
    faRepeat,
    faRotate,
    faRotateLeft,
    faRotateRight,
    faRulerHorizontal,
    faSliders,
    faStar,
    faStopwatch,
    faTableCells,
    faTrash,
    faTrashCan,
    faUser,
    faUsers,
    faVolumeXmark,
    faWandMagicSparkles,
    faWaveSquare,
    faXmark,
} from "@fortawesome/free-solid-svg-icons";

const transport = [faPlay, faPause, faBackward, faBackwardFast, faBackwardStep, faForward, faForwardFast, faRepeat, faStopwatch, faGaugeSimple, faVolumeXmark, faHeadphones];
const editing = [faPen, faTrash, faTrashCan, faClone, faRotate, faRotateLeft, faRotateRight, faClockRotateLeft, faWandMagicSparkles, faRulerHorizontal, faTableCells, faGrip, faHand, faHandPointUp];
const navigation = [faArrowLeft, faArrowRightArrowLeft, faArrowRightFromBracket, faArrowRightToBracket, faArrowUpFromBracket, faChevronDown, faChevronLeft, faChevronRight, faChevronUp];
const things = [faFile, faFileArrowUp, faFolder, faList, faMusic, faGuitar, faGamepad, faDrum, faMicrophone, faWaveSquare, faComment, faUser, faUsers, faClock, faSliders, faGear];
const marks = [faCheck, faXmark, faPlus, faStar, faStarOutline, faMagnifyingGlass, faLocationCrosshairs, faCircleQuestion, faEllipsis, faEllipsisVertical];

const ICONS = new Map<string, IconDefinition>(
    [...transport, ...editing, ...navigation, ...things, ...marks].map((icon) => [`${icon.prefix} ${icon.iconName}`, icon]),
);

/** `"name"` is a solid icon; `["far", "name"]`, the outline one */
type IconName = string | [string, string];

function find(name: IconName): IconDefinition {
    const [prefix, iconName] = Array.isArray(name) ? name : ["fas", name];
    const icon = ICONS.get(`${prefix} ${iconName}`);
    if (!icon) throw new Error(`Add the icon ${iconName} to src/app/icon.ts`);
    return icon;
}

/** An inline SVG as tall as the text and 1.25 times as wide, so that icons line up (styles/main.scss) */
export const FontAwesomeIcon = defineComponent({
    name: "FontAwesomeIcon",
    props: { icon: { type: [String, Array] as PropType<IconName>, required: true } },
    setup(props) {
        return () => {
            const { prefix, iconName, icon: [width, height, , , path] } = find(props.icon);
            return h("svg", {
                class: ["svg-inline--fa", `fa-${iconName}`],
                "data-prefix": prefix,
                "data-icon": iconName,
                viewBox: `0 0 ${width} ${height}`,
                "aria-hidden": "true",
                focusable: "false",
                role: "img",
                xmlns: "http://www.w3.org/2000/svg",
            }, [h("path", { fill: "currentColor", d: Array.isArray(path) ? path.join(" ") : path })]);
        };
    },
});
