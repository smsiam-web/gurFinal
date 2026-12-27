import {
  FiUsers,
  FiUser,
  FiCompass,
  FiGift,
  FiSettings,
  FiLayers,
  FiShoppingCart,
} from "react-icons/fi";
import { RxDashboard } from "react-icons/rx";
import { RiShoppingBag3Line } from "react-icons/ri";
import { AiOutlineBars, AiOutlineAppstoreAdd } from "react-icons/ai";
import { ImCreditCard } from "react-icons/im";
import { TbFileReport } from "react-icons/tb";
import { GiAmpleDress } from "react-icons/gi";

export const menus = [
  {
    pathname: "/",
    Icon: RxDashboard,
    title: "Dashboard",
    secure: false,
  },
    {
    pathname: "/search-order",
    Icon: AiOutlineAppstoreAdd,
    title: "Search Order",
    secure: true,
  },
    {
    pathname: "/place-gur/add-new",
    Icon: AiOutlineAppstoreAdd,
    title: "Place Gur",
    secure: true,
  },

  // {
  //   pathname: "/web-order",
  //   Icon: AiOutlineAppstoreAdd,
  //   title: "Web Order List",
  //   secure: true,
  // },


  {
    pathname: "/place-aam",
    Icon: AiOutlineAppstoreAdd,
    title: "Place Aam",
    secure: true,
  },
  // {
  //   pathname: "/place-aam/add-new",
  //   Icon: AiOutlineAppstoreAdd,
  //   title: "Quick Place",
  //   secure: true,
  // },
  // {
  //   pathname: "/delivery-report",
  //   Icon: TbFileReport,
  //   title: "Delivery Report",
  //   secure: true,
  // },
  // {
  //   pathname: "/support-tickets",
  //   Icon: RiShoppingBag3Line,
  //   title: "Support Tickets",
  //   secure: true,
  // },
  // {
  //   pathname: "/category",
  //   Icon: AiOutlineBars,
  //   title: "Category",
  //   secure: true,
  // },
  {
    pathname: "/customers",
    Icon: FiUsers,
    title: "Customers",
    secure: true,
  },
  {
    pathname: "/orders",
    Icon: FiCompass,
    title: "Orders",
    secure: true,
  },
  {
    pathname: "/orders-gur",
    Icon: FiCompass,
    title: "Gur Sticker",
    secure: true,
  },
  {
    pathname: "/orders-aam",
    Icon: FiCompass,
    title: "Orders Aam",
    secure: true,
  },
  {
    pathname: "/products",
    Icon: RiShoppingBag3Line,
    title: "Products",
    secure: true,
  },
  {
    pathname: "/our-staff",
    Icon: FiUser,
    title: "Our Staff",
    secure: true,
  },
  {
    pathname: "/setting",
    Icon: FiSettings,
    title: "Setting",
    secure: true,
  },
];

//Dashboard Total Card
export const priceOverview = [
  {
    title: "today order",
    Icon: FiLayers,
    price: 100,
    bg: "blue",
  },
  {
    title: "this month",
    Icon: FiShoppingCart,
    price: 1000,
    bg: "sky",
  },
  {
    title: "total order",
    Icon: ImCreditCard,
    price: 43000,
    bg: "green",
  },
];

//Products Category

export const PCATEGORY = [
  {
    name: "রাজশাহীর আম",
    id: "রাজশাহীর আম",
    path: "/rajshahiraam",
  },
  {
    name: "Jannat Fashon",
    id: "Jannat Fashon",
    path: "/JannatFashon",
  },
  {
    name: "খেজুরের গুড়",
    id: "খেজুরের গুড়",
    path: "/khejurergru",
  },
  {
    name: "আখের গুড়",
    id: "আখের গুড়",
    path: "/akher-gur",
  },
  {
    name: "মধু",
    id: "মধু",
    path: "/modhu",
  },
  {
    name: "সরিষার তেল",
    id: "সরিষার তেল",
    path: "/sorishar-tel",
  },
  {
    name: "রংপুরের আম",
    id: "রংপুরের আম",
    path: "/rongpureraam",
  },
];
export const CATEGORY = [
  {
    name: "Double",
    id:"Double"
  },
  {
    name: "12RIBS",
    id:"12RIBS"
  },
  {
    name: "16RIBS",
    id:"16RIBS"
  },
  {
    name: "24RIBS",
    id:"24RIBS"
  },
  {
    name: "3PCS",
    id:"3PCS"
  },
  {
    name: "KashmiriSuits",
    id:"KashmiriSuits"
  },
  {
    name: "Lungi_5Hat",
    id:"Lungi_5Hat"
  },
  {
    name: "Lungi_5Hat (3pcs)",
    id:"Lungi_5Hat (3pcs)"
  },
  {
    name: "Lungi_6Hat",
    id:"Lungi_6Hat"
  },
  {
    name: "Lungi_6Hat (3pcs)",
    id:"Lungi_6Hat (3pcs)"
  },
  {
    name: "Hoodie",
    id:"Hoodie"
  },
  {
    name: "Boxer",
    id:"Boxer"
  },
  {
    name: "HighNeck",
    id:"HighNeck"
  },
  {
    name: "Chador",
    id:"Chador"
  },
  {
    name: "OrganicFood",
    id: "OrganicFood"
  },
  {
    name: "GobindaVhog",
    id: "GobindaVhog"
  },
  {
    name: "Katimon",
    id: "Katimon"
  },
  {
    name: "Gopalvhog",
    id: "Gopalvhog"
  },
  {
    name: "Himsagor",
    id: "Himsagor"
  },
  {
    name: "Lengra",
    id: "Lengra"
  },
  {
    name: "Harivanga",
    id: "Harivanga"
  },
  {
    name: "Amropali",
    id: "Amropali"
  },
];

export const CCATEGORY = [
  {
    name: "Lungi",
    id: "Lungi",
  },
  {
    name: "খেজুরের পাটালি গুড় (গোল)",
    id: "খেজুরের পাটালি গুড় (গোল)",
  },
  {
    name: "খেজুরের পাটালি গুড় (পাটা)",
    id: "খেজুরের পাটালি গুড় (পাটা)",
  },
  {
    name: "খেজুরের পাটালি গুড় (ফয়েল)",
    id: "খেজুরের পাটালি গুড় (ফয়েল)",
  },
  {
    name: "খেজুরের পাটালি গুড় (Narkel)",
    id: "খেজুরের পাটালি গুড় (Narkel)",
  },
  {
    name: "খেজুরের লিকুইড / লালি গুড়",
    id: "খেজুরের লিকুইড / লালি গুড়",
  },
  {
    name: "খেজুরের ঝোলা / দানা গুড়",
    id: "খেজুরের ঝোলা / দানা গুড়",
  },

  {
    name: "গোপালভোগ",
    id: "গোপালভোগ",
  },
  {
    name: "হিমসাগর",
    id: "হিমসাগর",
  },
  {
    name: "ল্যাংড়া",
    id: "ল্যাংড়া",
  },
  {
    name: "আম্রপালি",
    id: "আম্রপালি",
  },
  {
    name: "হাড়িভাঙ্গা",
    id: "হাড়িভাঙ্গা",
  },
  {
    name: "বোম্বাই লিচু",
    id: "বোম্বাই লিচু",
  },
  {
    name: "চায়না 3 লিচু",
    id: "চায়না 3 লিচু",
  },
  {
    name: "আখের ঝোলা গুড়",
    id: "আখের ঝোলা গুড়",
  },
  {
    name: "আখেল দানা গুড়",
    id: "আখেল দানা গুড়",
  },
  {
    name: "আখেল লিকুইড গুড়",
    id: "আখেল লিকুইড গুড়",
  },
  {
    name: "খাটি ঘি",
    id: "খাটি ঘি",
  },
  {
    name: "প্রাকৃতিক মধু",
    id: "প্রাকৃতিক মধু",
  },
  {
    name: "চাষকৃত মধু",
    id: "চাষকৃত মধু",
  },
  {
    name: "সরিষার তেল",
    id: "সরিষার তেল",
  },
  {
    name: "পেয়ারা",
    id: "পেয়ারা",
  },
  {
    name: "রংপুরের আম",
    id: "রংপুরের আম",
  },
];

export const TCATEGORY = [
  {
    name: "Lungi",
    id: "Lungi",
  },
  {
    name: "আম",
    id: "আম",
  },
  {
    name: "খেজুরের গুড়",
    id: "খেজুরের গুড়",
  },
  {
    name: "লিচু",
    id: "লিচু",
  },
  {
    name: "আখের গুড়",
    id: "আখের গুড়",
  },
];

export const ROLE = [
  {
    name: "Admin",
    id: "Admin",
  },
  {
    name: "HR",
    id: "HR",
  },
  {
    name: "Sales Executive",
    id: "Sales Executive",
  },
];

export const STATUS = [
  { id: "Pending", name: "Pending" },
  { id: "Processing", name: "Processing" },
  { id: "Shipped", name: "Shipped" },
  { id: "Delivered", name: "Delivered" },
  { id: "Cancelled", name: "Cancelled" },
];

export const ERROR_MEANINGS = {
  0: "Success. Everything worked as expected.",
  400: "Missing or invalid parameter.",
  403: "Permission denied.",
  404: "Resource not found.",
  405: "Authorization required.",
  409: "Unknown server error.",
  410: "Account expired.",
  411: "Reseller account expired or suspended.",
  412: "Invalid schedule.",
  413: "Invalid Sender ID.",
  414: "Message is empty.",
  415: "Message is too long.",
  416: "No valid number found.",
  417: "Insufficient balance.",
  420: "Content blocked.",
  421: "Only registered phone number allowed until first recharge.",
};
