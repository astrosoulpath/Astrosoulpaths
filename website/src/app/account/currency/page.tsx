import styles from '@/features/account/currency-preferences.module.css';
import type { Metadata } from 'next';
import { CurrencyPreferences } from '@/features/account/CurrencyPreferences';
export const metadata:Metadata={title:'Country and currency',robots:{index:false,follow:false}};
export default function Page(){return <main className={styles.page}><CurrencyPreferences/></main>;}
