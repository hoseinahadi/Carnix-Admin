"use client";
import React,{createContext,useContext,useEffect,useState} from 'react';
import {api,tokenStore,unwrapData} from '@/lib/api';
import {usePathname,useRouter} from 'next/navigation';
type Auth={user:any;loading:boolean;sessionError:boolean;login:(u:string,p:string)=>Promise<void>;logout:()=>Promise<void>;refresh:()=>Promise<void>};
const C=createContext<Auth|null>(null);
export function AuthProvider({children}:{children:React.ReactNode}){
 const [user,setUser]=useState<any>(null); const [loading,setLoading]=useState(true); const [sessionError,setSessionError]=useState(false); const path=usePathname(); const router=useRouter();
 const refresh=async()=>{setLoading(true);setSessionError(false);const t=tokenStore.get(); if(!t){setUser(null);setLoading(false);return;} try{const x=await api('api/Auth/me');setUser(unwrapData(x));}catch{if(tokenStore.get()) setSessionError(true);else setUser(null);}finally{setLoading(false)}};
 useEffect(()=>{refresh()},[]);
 useEffect(()=>{if(!loading && !sessionError && !user && path.startsWith('/admin')) router.replace('/login')},[loading,sessionError,user,path,router]);
 const login=async(u:string,p:string)=>{const x:any=unwrapData(await api('api/Auth/login',{method:'POST',body:{userName:u,password:p,rememberMe:true}})); const t=x?.accessToken||x?.AccessToken||x?.token||x?.Token; const refreshToken=x?.refreshToken||x?.RefreshToken; if(typeof t!=='string'||!t) throw new Error(x?.message||x?.Message||'توکن ورود دریافت نشد.'); tokenStore.set(t,typeof refreshToken==='string'?refreshToken:undefined,true);try{const me=await api('api/Auth/me');setUser(unwrapData(me));setSessionError(false);setLoading(false);router.replace('/admin/dashboard')}catch(error){const status=(error as {status?:number})?.status;if(tokenStore.get()&&(status===undefined||status>=500)){setUser(null);setSessionError(true);setLoading(false);router.replace('/admin/dashboard');return}tokenStore.clear();setUser(null);throw error}};
 const logout=async()=>{try{await api('api/Auth/logout',{method:'POST'})}catch{} tokenStore.clear();setUser(null);router.replace('/login')};
 return <C.Provider value={{user,loading,sessionError,login,logout,refresh}}>{children}</C.Provider>
}
export const useAuth=()=>{const x=useContext(C);if(!x)throw new Error('AuthProvider missing');return x};
