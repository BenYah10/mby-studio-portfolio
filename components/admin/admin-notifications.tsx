"use client";
/** ADM-11-C03 — notifications workspace entry. */
import AdminMonitoring from "./admin-monitoring";
import type {Language,Zone} from "@/lib/admin/preferences";
export default function Workspace(props:{language:Language;zone:Zone}){return <AdminMonitoring kind="notifications" {...props}/>;}
