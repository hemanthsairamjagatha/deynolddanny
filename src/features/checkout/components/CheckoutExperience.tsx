import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  $cartItems,
  $subtotalNum,
  $appliedCoupon,
  applyCoupon,
  removeCoupon,
  $discountNum,
  $totalPayableNum,
  clearCart,
  syncCartWithBackend
} from '../../cart/store/cart.store';
import {
  submitCheckoutApi,
  verifyPaymentApi,
  pollPaymentStatusApi,
  fetchStorefrontConfigApi,
  lookupPincodeApi,
  searchAddressApi,
  type CheckoutPayload
} from '../api/checkout.api';
import { sendOtpApi, verifyOtpApi, getProfileApi, logoutApi } from '../../auth/api/auth.api';
import {
  getAccessToken,
  getStoredClientEmail,
  setStoredClientEmail,
  ensureAuthenticatedSession,
  clearClientSession,
  getSessionId,
  apiFetch
} from '../../../lib/api/client';
import { ecommerceConfig } from '../../../config/ecommerce.config';

export interface SavedAddress {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  address: string;
  apartment?: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  phone: string;
}

export interface AddressSuggestion {
  id: string;
  title: string;
  subtitle: string;
  line1: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
}

const ALL_INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const INTERNATIONAL_PROVINCES = [
  'Rome',
  'Milan',
  'Florence',
  'Venice',
  'Turin',
  'Bologna',
  'Naples',
  'Other / International',
];

function matchProvince(stateStr: string): string {
  if (!stateStr) return '';
  const clean = stateStr.trim().toLowerCase();
  for (const s of ALL_INDIAN_STATES) {
    if (s.toLowerCase() === clean) return s;
  }
  for (const s of ALL_INDIAN_STATES) {
    if (clean.includes(s.toLowerCase()) || s.toLowerCase().includes(clean)) return s;
  }
  for (const s of INTERNATIONAL_PROVINCES) {
    if (s.toLowerCase() === clean || clean.includes(s.toLowerCase())) return s;
  }
  return stateStr;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function loadCashfreeScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Cashfree) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const CheckoutExperience: React.FC = () => {
  const items = useStore($cartItems);
  const subtotal = useStore($subtotalNum);
  const appliedCoupon = useStore($appliedCoupon);
  const discount = useStore($discountNum);
  const totalAfterDiscount = useStore($totalPayableNum);

  const [freeShippingThreshold, setFreeShippingThreshold] = useState<number>(
    ecommerceConfig.freeShippingThreshold,
  );
  const [standardShipping, setStandardShipping] = useState<number>(
    ecommerceConfig.standardShippingRate,
  );
  const [testModeEnabled, setTestModeEnabled] = useState<boolean>(false);
  const shippingFee = subtotal > 0 && subtotal < freeShippingThreshold ? standardShipping : 0;
  const totalPayable = totalAfterDiscount + shippingFee;

  const [checkoutPromoCode, setCheckoutPromoCode] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoSuccess, setPromoSuccess] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>('');
  const lastCheckoutFingerprintRef = useRef<string>('');

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [email, setEmail] = useState(() => getStoredClientEmail() || '');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  // Address fields matching user's reference design
  const [country, setCountry] = useState('India');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [address, setAddress] = useState('');
  const [apartment, setApartment] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [phone, setPhone] = useState('');
  const [saveInfo, setSaveInfo] = useState(true);
  const [showPhoneInfo, setShowPhoneInfo] = useState(false);

  // Saved addresses state
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isUsingNewAddress, setIsUsingNewAddress] = useState(false);

  // Address autocomplete state
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [isLoadingAddress, setIsLoadingAddress] = useState(false);
  const [showAddressDropdown, setShowAddressDropdown] = useState(false);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const addressContainerRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    orderNumber: string;
    total: string;
    name: string;
    address: string;
  } | null>(null);

  const fontStyle = {
    fontFamily: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  };

  const font16 = {
    fontFamily: "'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: '16px'
  };

  const inputStyle: React.CSSProperties = {
    ...font16,
    border: '1px solid #d4d4d4',
    backgroundColor: '#ffffff',
    borderRadius: '4px',
    outline: 'none',
    boxSizing: 'border-box'
  };

  useEffect(() => {
    syncCartWithBackend();
    fetchStorefrontConfigApi()
      .then((res) => {
        if (res.success && res.data) {
          if (typeof res.data.freeShippingThresholdPaise === 'number') {
            setFreeShippingThreshold(Math.round(res.data.freeShippingThresholdPaise / 100));
          }
          if (typeof res.data.standardShippingPaise === 'number') {
            setStandardShipping(Math.round(res.data.standardShippingPaise / 100));
          }
          if (typeof res.data.testFallbackEnabled === 'boolean') {
            setTestModeEnabled(res.data.testFallbackEnabled);
          }
        }
      })
      .catch(() => {});

    const initializeAuth = async () => {
      const storedEmail = getStoredClientEmail();
      if (storedEmail) {
        setEmail(storedEmail);
      }

      const activeToken = getAccessToken() || (await ensureAuthenticatedSession());
      if (activeToken) {
        setIsAuthenticated(true);
        try {
          const res = await getProfileApi();
          if (res.success && res.data) {
            setEmail(res.data.email);
            setStoredClientEmail(res.data.email);
            if (res.data.fullName) {
              const parts = res.data.fullName.split(' ');
              setFirstName((prev) => prev || parts[0] || '');
              setLastName((prev) => prev || parts.slice(1).join(' ') || '');
            }
          }
        } catch {
          // Non-fatal: keep current email and session active
        }
      } else {
        setIsAuthenticated(false);
      }
    };

    const handleSessionCleared = () => {
      setIsAuthenticated(false);
      setOtpSent(false);
      setOtp('');
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        syncCartWithBackend();
      }
    };

    window.addEventListener('dd:session-cleared', handleSessionCleared);
    window.addEventListener('pageshow', handlePageShow);
    initializeAuth();
    return () => {
      window.removeEventListener('dd:session-cleared', handleSessionCleared);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  const handleApplyCheckoutPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = checkoutPromoCode.trim().toUpperCase();
    if (!clean) return;

    setIsApplyingPromo(true);
    setPromoError(null);
    setPromoSuccess(null);

    try {
      const res = await apiFetch<any>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: clean,
          cartSubtotalPaise: Math.round(subtotal * 100),
        }),
      });

      if (res.success && res.data?.valid) {
        const discountPaise = Number(res.data.discountPaise || 0);
        const discountNum = discountPaise / 100;
        // Applying a coupon changes the payable amount — force a fresh order & Cashfree session
        idempotencyKeyRef.current = '';
        setErrorMessage(null);
        applyCoupon({
          code: res.data.code || clean,
          discountType: res.data.discountType === 'fixed_amount' ? 'fixed_amount' : 'percentage',
          discountValue: Number(res.data.discountValue || 0),
          maxDiscountPaise: res.data.maxDiscountPaise ?? null,
          discountPaise,
          discountNum,
          minOrderPaise: res.data.minOrderPaise ?? null,
        });
        setPromoSuccess(`Code "${res.data.code || clean}" applied successfully.`);
        setCheckoutPromoCode('');
      } else {
        setPromoError(res.data?.error || res.error?.message || 'Invalid code or minimum order requirement not met.');
      }
    } catch {
      setPromoError('Could not validate code. Please try again.');
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const handleRemoveCheckoutPromo = () => {
    idempotencyKeyRef.current = '';
    setErrorMessage(null);
    removeCoupon();
    setPromoSuccess(null);
    setPromoError(null);
  };

  // Apply a saved address to form inputs
  const applySavedAddress = (addr: SavedAddress) => {
    setSelectedAddressId(addr.id);
    setIsUsingNewAddress(false);
    setFirstName(addr.firstName || '');
    setLastName(addr.lastName || '');
    setAddress(addr.address || '');
    setApartment(addr.apartment || '');
    setCity(addr.city || '');
    setProvince(matchProvince(addr.province || ''));
    setPostalCode(addr.postalCode || '');
    setCountry(addr.country || 'India');
    setPhone(addr.phone || '');
  };

  const handleDeleteSavedAddress = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = savedAddresses.filter((a) => a.id !== id);
    setSavedAddresses(updated);
    try {
      localStorage.setItem('dd_saved_addresses', JSON.stringify(updated));
    } catch {
      // Ignore
    }
    if (selectedAddressId === id) {
      if (updated.length > 0) {
        applySavedAddress(updated[0]);
      } else {
        setSelectedAddressId(null);
        setIsUsingNewAddress(true);
        setFirstName('');
        setLastName('');
        setAddress('');
        setApartment('');
        setCity('');
        setProvince('');
        setPostalCode('');
        setPhone('');
      }
    }
  };

  // Save address both to localStorage (instant repeat recognition) and backend (if authed)
  const saveAddressLocallyAndRemote = async (newAddr: SavedAddress) => {
    try {
      const KEY = 'dd_saved_addresses';
      const existingStr = localStorage.getItem(KEY);
      let list: SavedAddress[] = existingStr ? JSON.parse(existingStr) : [];
      list = list.filter(
        (a) =>
          !(
            a.address.toLowerCase().trim() === newAddr.address.toLowerCase().trim() &&
            a.postalCode.trim() === newAddr.postalCode.trim()
          ),
      );
      list.unshift(newAddr);
      list = list.slice(0, 5); // Keep up to 5 most recent
      localStorage.setItem(KEY, JSON.stringify(list));
      setSavedAddresses(list);
    } catch {
      // Local storage non-critical
    }

    if (isAuthenticated) {
      try {
        await apiFetch('/api/users/me/addresses', {
          method: 'POST',
          body: JSON.stringify({
            addressType: 'Home',
            fullName: `${newAddr.firstName} ${newAddr.lastName}`.trim(),
            phone: newAddr.phone,
            line1: newAddr.address,
            line2: newAddr.apartment || undefined,
            city: newAddr.city,
            state: newAddr.province,
            pincode: newAddr.postalCode,
            country: newAddr.country || 'India',
            isDefault: true,
          }),
        });
      } catch {
        // Backend address book sync non-critical
      }
    }
  };

  // Initial load: retrieve saved addresses from localStorage
  useEffect(() => {
    try {
      const KEY = 'dd_saved_addresses';
      const localStr = localStorage.getItem(KEY);
      if (localStr) {
        const parsed: SavedAddress[] = JSON.parse(localStr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSavedAddresses(parsed);
          applySavedAddress(parsed[0]);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  // When authenticated, sync with remote address book from Cloudflare D1
  useEffect(() => {
    if (isAuthenticated) {
      apiFetch<{ items: any[] }>('/api/users/me/addresses').then((res) => {
        if (res.success && res.data?.items && res.data.items.length > 0) {
          const remoteAddrs: SavedAddress[] = res.data.items.map((item: any) => {
            const parts = (item.full_name || '').split(' ');
            return {
              id: item.id,
              fullName: item.full_name || '',
              firstName: parts[0] || '',
              lastName: parts.slice(1).join(' ') || '',
              address: item.line1,
              apartment: item.line2 || '',
              city: item.city,
              province: item.state,
              postalCode: item.pincode,
              country: item.country || 'India',
              phone: item.phone || '',
            };
          });

          setSavedAddresses((prev) => {
            const combined = [...remoteAddrs, ...prev];
            const seen = new Set<string>();
            const deduped: SavedAddress[] = [];
            for (const a of combined) {
              const key = `${a.address.toLowerCase().trim()}-${a.postalCode.trim()}`;
              if (!seen.has(key)) {
                seen.add(key);
                deduped.push(a);
              }
            }
            if (deduped.length > 0 && !selectedAddressId) {
              applySavedAddress(deduped[0]);
            }
            return deduped;
          });
        }
      });
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addressContainerRef.current && !addressContainerRef.current.contains(e.target as Node)) {
        setShowAddressDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // GPS Auto-detect current location
  const handleDetectLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setErrorMessage('Geolocation is not supported by your browser.');
      return;
    }

    setIsDetectingLocation(true);
    setErrorMessage(null);
    setLocationNotice(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;

          const searchRes = await searchAddressApi({ lat, lon });
          const data = searchRes.success ? searchRes.data?.result : null;

          if (data && data.address) {
            const a = data.address;
            const streetParts = [
              a.house_number || a.house_name || a.building,
              a.road || a.street || a.footway,
              a.residential,
              a.quarter || a.neighbourhood || a.subdivision,
              a.suburb,
              (a.city || a.town) ? a.village : null,
            ].filter(Boolean);

            const uniqueParts = Array.from(new Set(streetParts));
            const resolvedStreet =
              uniqueParts.length > 0
                ? uniqueParts.join(', ')
                : (data.display_name ? data.display_name.split(',').slice(0, 3).join(', ').trim() : (data.name || ''));

            const resolvedCity = a.city || a.town || a.village || a.county || a.state_district || '';
            const resolvedState = a.state || '';
            let resolvedPostcode = a.postcode || '';
            if (!resolvedPostcode && data.display_name) {
              const pinMatch = data.display_name.match(/\b\d{6}\b/);
              if (pinMatch) resolvedPostcode = pinMatch[0];
            }
            const resolvedCountry = a.country || 'India';

            if (resolvedStreet) setAddress(resolvedStreet);
            if (resolvedCity) setCity(resolvedCity);
            if (resolvedState) setProvince(matchProvince(resolvedState));
            if (resolvedPostcode) setPostalCode(resolvedPostcode);
            if (resolvedCountry) setCountry(resolvedCountry);

            setLocationNotice(`Location detected: ${resolvedCity ? resolvedCity + ', ' : ''}${resolvedState || resolvedCountry}`);
          } else {
            setErrorMessage('Could not determine exact street address from GPS. Please type your address.');
          }
        } catch (err) {
          console.error('Reverse geocode error:', err);
          setErrorMessage('Failed to fetch address details for your location.');
        } finally {
          setIsDetectingLocation(false);
        }
      },
      (err) => {
        setIsDetectingLocation(false);
        const rawMsg = (err?.message || '').toLowerCase();
        if (err.code === err.PERMISSION_DENIED) {
          if (rawMsg.includes('permissions policy')) {
            setErrorMessage('Location lookup is currently blocked by site policy. Please type your address.');
          } else {
            setErrorMessage('Location permission was denied. Please allow location access in your browser and OS settings, or type your address.');
          }
        } else if (err.code === err.TIMEOUT) {
          setErrorMessage('Location request timed out. Please try again or type your address.');
        } else {
          setErrorMessage('Unable to retrieve your location. Please type your address.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  // High-precision address search: Nominatim (all villages/streets) + Postal Pincode + Photon fallback
  const handleAddressSearch = (query: string) => {
    setAddress(query);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setAddressSuggestions([]);
      setShowAddressDropdown(false);
      return;
    }

    debounceTimerRef.current = setTimeout(async () => {
      setIsLoadingAddress(true);
      try {
        const results: AddressSuggestion[] = [];

        // 1. Check if query contains an Indian 6-digit pincode via BFF proxy
        const pinMatch = trimmed.match(/\b\d{6}\b/);
        if (pinMatch) {
          try {
            const pinRes = await lookupPincodeApi(pinMatch[0]);
            const offices = pinRes.success ? pinRes.data?.postOffices : [];
            if (Array.isArray(offices)) {
              offices.slice(0, 4).forEach((po, idx) => {
                results.push({
                  id: `pin-${idx}-${po.name}`,
                  title: `${po.name}, ${po.district}`,
                  subtitle: `${po.state}, PIN ${po.pincode}`,
                  line1: po.name,
                  city: po.district || po.name,
                  state: po.state,
                  postcode: po.pincode,
                  country: 'India',
                });
              });
            }
          } catch {
            // Ignore error
          }
        }

        // 2. Query geocoding via backend BFF proxy (rate-limited & timeout-safe)
        const geoRes = await searchAddressApi({ q: trimmed, country });
        const nominatimData = geoRes.success ? geoRes.data?.suggestions : [];

        if (Array.isArray(nominatimData) && nominatimData.length > 0) {
          nominatimData.forEach((item: any, idx: number) => {
            const a = item.address || {};
            const title =
              item.name ||
              a.road ||
              a.village ||
              a.town ||
              a.residential ||
              a.suburb ||
              trimmed;
            const localityParts = [
              a.house_number,
              a.road || a.street,
              a.neighbourhood || a.suburb || a.residential,
              (a.city || a.town) ? a.village : null,
            ].filter(Boolean);
            const line1 = localityParts.length > 0 ? Array.from(new Set(localityParts)).join(', ') : title;
            const city = a.city || a.town || a.village || a.county || a.state_district || '';
            const state = a.state || '';
            let postcode = a.postcode || '';
            if (!postcode && item.display_name) {
              const pinExtract = item.display_name.match(/\b\d{6}\b/);
              if (pinExtract) postcode = pinExtract[0];
            }
            const ctry = a.country || country;

            const subtitleParts = [
              a.suburb || a.neighbourhood,
              city && city !== title ? city : null,
              a.county,
              a.state_district && a.state_district !== city ? a.state_district : null,
              state,
              postcode ? `PIN ${postcode}` : null,
            ].filter(Boolean);
            const subtitle = Array.from(new Set(subtitleParts)).join(', ');

            results.push({
              id: `nom-${idx}-${item.place_id || title}`,
              title,
              subtitle: subtitle || `${city}, ${state} ${postcode}`,
              line1,
              city,
              state,
              postcode,
              country: ctry,
            });
          });
        }

        setAddressSuggestions(results);
        setShowAddressDropdown(results.length > 0);
      } catch (err) {
        console.error('Address search error:', err);
      } finally {
        setIsLoadingAddress(false);
      }
    }, 300);
  };

  const handleSelectAddress = (item: AddressSuggestion) => {
    setAddress(item.line1 || item.title);
    if (item.city) setCity(item.city);
    if (item.state) {
      setProvince(matchProvince(item.state));
    }
    if (item.postcode) setPostalCode(item.postcode);
    if (item.country) setCountry(item.country);
    setShowAddressDropdown(false);
  };

  const handlePostalCodeChange = async (val: string) => {
    setPostalCode(val);
    const clean = val.trim();
    if (clean.length === 6 && /^\d{6}$/.test(clean) && country === 'India') {
      try {
        const pinRes = await lookupPincodeApi(clean);
        const po = pinRes.success ? pinRes.data?.postOffices?.[0] : undefined;
        if (po) {
          if (!city) setCity(po.district || po.name);
          if (po.state) {
            setProvince(matchProvince(po.state));
          }
        }
      } catch {
        // Non-critical
      }
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    setErrorMessage(null);
    setIsVerifying(true);
    try {
      const res = await sendOtpApi(email);
      if (res.success) {
        setOtpSent(true);
      } else {
        setErrorMessage(res.error?.message || 'Failed to send verification code.');
      }
    } catch {
      setErrorMessage('Could not connect to authentication service.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim()) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }
    setErrorMessage(null);
    setIsVerifying(true);
    try {
      const res = await verifyOtpApi(email, otp);
      if (res.success) {
        setIsAuthenticated(true);
        setOtpSent(false);

        // Merge guest cart items into authenticated user account
        const sessionId = getSessionId();
        if (sessionId) {
          apiFetch('/api/cart/merge', {
            method: 'POST',
            body: JSON.stringify({ sessionId }),
          }).catch(() => {});
        }

        // Auto-fill client name if previously saved
        getProfileApi().then((pRes) => {
          if (pRes.success && pRes.data?.fullName && !firstName && !lastName) {
            const parts = pRes.data.fullName.split(' ');
            setFirstName(parts[0] || '');
            setLastName(parts.slice(1).join(' ') || '');
          }
        });
      } else {
        setErrorMessage(res.error?.message || 'Invalid code. Please try again.');
      }
    } catch {
      setErrorMessage('Verification failed.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isAuthenticated) {
      setErrorMessage('Please confirm the 6-digit verification code in Step 1 to authorize and complete your order.');
      if (email.trim() && !otpSent) {
        handleSendOtp({ preventDefault: () => {} } as React.FormEvent);
      }
      const step1El = document.getElementById('checkout-step-1');
      if (step1El) {
        step1El.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (!fullName) {
      setErrorMessage('Please provide your first and last name.');
      return;
    }
    if (!address.trim()) {
      setErrorMessage('Please provide your street address.');
      return;
    }
    if (!city.trim()) {
      setErrorMessage('Please provide your city.');
      return;
    }
    if (!postalCode.trim()) {
      setErrorMessage('Please provide your postal code.');
      return;
    }
    // Clean and validate Indian phone number (strip +91, 0, spaces, dashes)
    let cleanDigits = phone.replace(/\D/g, '');
    if (cleanDigits.length === 12 && cleanDigits.startsWith('91')) cleanDigits = cleanDigits.slice(2);
    if (cleanDigits.length === 11 && cleanDigits.startsWith('0')) cleanDigits = cleanDigits.slice(1);

    if (!cleanDigits || !/^[6-9]\d{9}$/.test(cleanDigits)) {
      setErrorMessage('Please provide a valid 10-digit Indian mobile number (e.g. 9876543210).');
      return;
    }

    const cleanPincode = postalCode.replace(/\D/g, '');
    if (cleanPincode.length !== 6) {
      setErrorMessage('Please provide a valid 6-digit postal pincode.');
      return;
    }

    // Map current wardrobe items for checkout commitment
    const checkoutItems = items.map((it) => ({
      variantId: it.variantId || `${it.id}-${it.size.replace(/\s+/g, '')}`,
      productId: it.id,
      size: it.size,
      color: it.color,
      quantity: it.qty,
    }));

    const payload: CheckoutPayload = {
      shippingName: fullName,
      shippingPhone: cleanDigits,
      shippingLine1: address.trim(),
      shippingLine2: apartment.trim() || undefined,
      shippingCity: city.trim(),
      shippingState: province.trim() || 'Maharashtra',
      shippingPincode: cleanPincode,
      shippingCountry: country,
      couponCode: appliedCoupon?.code,
      clientExpectedTotalPaise: Math.round(totalPayable * 100),
      items: checkoutItems,
    };

    // Fingerprint current bag, coupon, payable total, and delivery details so ANY modification
    // always generates a fresh Idempotency-Key & Cashfree session rather than replaying an older amount.
    const checkoutFingerprint = JSON.stringify({
      coupon: (appliedCoupon?.code || '').trim().toUpperCase(),
      expectedPaise: Math.round(totalPayable * 100),
      items: checkoutItems.map((it) => `${it.variantId}:${it.quantity}`),
      line1: address.trim(),
      pin: cleanPincode,
      phone: cleanDigits,
    });

    if (
      !idempotencyKeyRef.current ||
      lastCheckoutFingerprintRef.current !== checkoutFingerprint
    ) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      lastCheckoutFingerprintRef.current = checkoutFingerprint;
    }

    setIsSubmitting(true);
    try {
      const res = await submitCheckoutApi(payload, idempotencyKeyRef.current);
      if (!res.success || !res.data) {
        console.error('[Checkout Submission Failed]', res);
        // Reset idempotency key on any checkout rejection so the next retry starts fresh
        idempotencyKeyRef.current = '';
        lastCheckoutFingerprintRef.current = '';
        if (res.error?.code === 'PRICE_CHANGED') {
          // Refresh live bag prices & shipping thresholds so the Order Summary immediately reflects server truth
          syncCartWithBackend();
          fetchStorefrontConfigApi()
            .then((cfg) => {
              if (cfg.success && cfg.data) {
                if (typeof cfg.data.freeShippingThresholdPaise === 'number') {
                  setFreeShippingThreshold(Math.round(cfg.data.freeShippingThresholdPaise / 100));
                }
                if (typeof cfg.data.standardShippingPaise === 'number') {
                  setStandardShipping(Math.round(cfg.data.standardShippingPaise / 100));
                }
              }
            })
            .catch(() => {});
        }
        const errorMsg =
          res.error?.message ||
          (res.error as any)?.issues?.[0]?.message ||
          (res as any)?.message ||
          'Could not initialize order. Please verify your details and try again.';
        setErrorMessage(errorMsg);
        setIsSubmitting(false);
        return;
      }

      const {
        orderId,
        orderNumber,
        totalPaise,
        alreadyPaid,
        razorpayOrderId,
        razorpayKeyId,
        paymentSessionId,
        cfOrderId,
        cashfreeEnvironment,
      } = res.data;

      // Belt-and-suspenders guard: never open a payment modal for a different amount than shown in Order Summary
      const expectedTotalPaise = Math.round(totalPayable * 100);
      if (!alreadyPaid && totalPaise !== expectedTotalPaise) {
        idempotencyKeyRef.current = '';
        lastCheckoutFingerprintRef.current = '';
        setErrorMessage(
          `Payment session amount (₹${(totalPaise / 100).toFixed(2)}) did not match your Order Summary (₹${(expectedTotalPaise / 100).toFixed(2)}). Please click Authorize & Place Order again to create a fresh session.`,
        );
        setIsSubmitting(false);
        return;
      }

      // Save address for future one-click checkout
      const newSavedAddr: SavedAddress = {
        id: `addr_${Date.now()}`,
        fullName,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        address: address.trim(),
        apartment: apartment.trim(),
        city: city.trim(),
        province: province.trim(),
        postalCode: postalCode.trim(),
        country: country.trim(),
        phone: phone.trim(),
      };
      saveAddressLocallyAndRemote(newSavedAddr);

      // Helper to finalize completed state on frontend strictly after authoritative confirmation
      const finalizeSuccess = () => {
        idempotencyKeyRef.current = '';
        lastCheckoutFingerprintRef.current = '';
        clearCart();
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('dd_last_order', orderNumber);
            if (email.trim() || cleanDigits) {
              localStorage.setItem('dd_last_order_contact', email.trim() || cleanDigits);
            }
          }
        } catch {}
        setCompletedOrder({
          orderNumber,
          total: res.data?.totalFormatted || `₹ ${(totalPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })} INR`,
          name: fullName,
          address: `${address}, ${apartment ? apartment + ', ' : ''}${city}, ${province} ${postalCode}, ${country}`,
        });
        setIsSubmitting(false);
      };

      // If an idempotent retry matched an already-paid order, confirm immediately without double-charging
      if (alreadyPaid) {
        finalizeSuccess();
        return;
      }

      // ── GATEWAY 1: CASHFREE JS SDK v3 CHECKOUT (PRIMARY) ──────────────────
      if (paymentSessionId) {
        const cfLoaded = await loadCashfreeScript();
        if (!cfLoaded) {
          setErrorMessage('Unable to load secure Cashfree payment gateway. Please check your connection and retry.');
          setIsSubmitting(false);
          return;
        }

        try {
          const cfGlobal = (window as any).Cashfree;
          const cfMode = cashfreeEnvironment === 'sandbox' ? 'sandbox' : 'production';
          const cashfree =
            typeof cfGlobal === 'function' ? cfGlobal({ mode: cfMode }) : null;

          if (!cashfree || typeof cashfree.checkout !== 'function') {
            throw new Error('Cashfree checkout SDK did not initialize cleanly.');
          }

          const confirmationReturnUrl = `${window.location.origin}/checkout/confirmation?order_id=${encodeURIComponent(orderId)}&order_number=${encodeURIComponent(orderNumber)}`;

          const checkBackendAfterModalClose = async (fallbackError?: string) => {
            try {
              const verifyRes = await verifyPaymentApi({
                orderId,
                cfOrderId: cfOrderId || orderNumber,
                orderNumber,
              });
              if (
                verifyRes.success &&
                verifyRes.data &&
                (verifyRes.data.paymentStatus === 'paid' ||
                  verifyRes.data.paymentStatus === 'partially_refunded')
              ) {
                finalizeSuccess();
                return;
              }
              // Bank/UPI settlement still pending — hand off to confirmation polling page
              if (
                verifyRes.success &&
                verifyRes.data?.paymentStatus === 'pending' &&
                !fallbackError
              ) {
                window.location.href = confirmationReturnUrl;
                return;
              }
              const pollRes = await pollPaymentStatusApi(orderId);
              if (
                pollRes.success &&
                pollRes.data &&
                (pollRes.data.paymentStatus === 'paid' ||
                  pollRes.data.paymentStatus === 'partially_refunded')
              ) {
                finalizeSuccess();
                return;
              }
              setIsSubmitting(false);
              setErrorMessage(
                fallbackError ||
                  (!verifyRes.success ? verifyRes.error?.message : undefined) ||
                  pollRes.data?.failureMessage ||
                  'Payment was not completed. Your reservation remains held for 15 minutes — click Pay again to retry.',
              );
            } catch (verErr: any) {
              setIsSubmitting(false);
              setErrorMessage(
                fallbackError ||
                  verErr?.message ||
                  'Payment verification encountered an issue. If debited, check Account Orders shortly.',
              );
            }
          };

          cashfree
            .checkout({
              paymentSessionId,
              returnUrl: confirmationReturnUrl,
              redirectTarget: '_modal',
            })
            .then(async (result: any) => {
              // Full-page redirect (UPI / 3DS / Netbanking) — browser navigates to confirmationReturnUrl
              if (result?.redirect) {
                return;
              }

              // Payment returned inside modal — authoritatively verify with backend
              if (result?.paymentDetails) {
                await checkBackendAfterModalClose();
                return;
              }

              // Modal dismissed or payment error — still poll backend once in case UPI settled before close
              if (result?.error) {
                await checkBackendAfterModalClose(
                  result.error.message || 'Payment was cancelled or unsuccessful.',
                );
                return;
              }

              // Modal closed cleanly with empty result — verify once before unlocking button
              await checkBackendAfterModalClose(
                'Payment window closed before completion. Your items remain reserved for 15 minutes.',
              );
            })
            .catch(async (cfErr: any) => {
              await checkBackendAfterModalClose(
                cfErr?.message || 'Payment modal closed before completion.',
              );
            });
        } catch (initErr: any) {
          setIsSubmitting(false);
          setErrorMessage(
            initErr?.message ||
              `Unable to launch Cashfree payment gateway for order ${orderNumber}. Please retry or contact concierge.`,
          );
        }
      }
      // ── GATEWAY 2: RAZORPAY STANDARD CHECKOUT (OPTIONAL SECONDARY) ─────────
      else if (razorpayOrderId && razorpayKeyId) {
        const scriptLoaded = await loadRazorpayScript();
        if (!scriptLoaded) {
          setErrorMessage('Unable to load secure Razorpay gateway. Please check your connection.');
          setIsSubmitting(false);
          return;
        }

        const options = {
          key: razorpayKeyId,
          amount: totalPaise,
          currency: 'INR',
          name: 'DEYNOLD DANNY',
          description: `Sartorial Order ${orderNumber}`,
          image: '/logo.png',
          order_id: razorpayOrderId,
          prefill: {
            name: fullName,
            email: email,
            contact: phone.trim(),
          },
          theme: {
            color: '#111111',
          },
          modal: {
            ondismiss: () => {
              setIsSubmitting(false);
              setErrorMessage('Payment was cancelled. Your sartorial reservation remains held for 15 minutes.');
            },
          },
          handler: async (response: any) => {
            try {
              setIsSubmitting(true);
              const verifyRes = await verifyPaymentApi({
                orderId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });

              if (verifyRes.success) {
                finalizeSuccess();
              } else {
                setErrorMessage(
                  verifyRes.error?.message ||
                    'Payment captured but verification encountered an issue. Our concierge has been alerted.',
                );
              }
            } catch (err: any) {
              setErrorMessage(err.message || 'Payment verification failed.');
            } finally {
              setIsSubmitting(false);
            }
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on('payment.failed', (resp: any) => {
          setIsSubmitting(false);
          setErrorMessage(`Payment declined: ${resp.error?.description || 'Transaction unsuccessful.'}`);
        });
        rzp.open();
      }
      // ── GATEWAY 3: EXPLICIT DEVELOPMENT SANDBOX TEST FALLBACK ────────────────
      else if (res.data.gateway === 'test') {
        const verifyRes = await verifyPaymentApi({ orderId });
        if (verifyRes.success) {
          finalizeSuccess();
        } else {
          setIsSubmitting(false);
          setErrorMessage(
            verifyRes.error?.message ||
              `Sandbox verification failed for order ${orderNumber}. Please retry.`,
          );
        }
      } else {
        setIsSubmitting(false);
        setErrorMessage(
          `Payment session was not returned for order ${orderNumber}. No charge was processed — please retry payment.`,
        );
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred during checkout.');
      setIsSubmitting(false);
    }
  };

  // Order Confirmed Screen
  if (completedOrder) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-6 text-center font-montserrat" style={fontStyle}>
        <div className="w-16 h-16 bg-neutral-900 text-white rounded-full flex items-center justify-center mx-auto mb-6">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <span className="text-[12px] uppercase tracking-[0.25em] text-neutral-400 block mb-2" style={fontStyle}>
          Sartorial Order Confirmed
        </span>
        <h1 className="text-3xl font-light text-neutral-900 mb-3" style={fontStyle}>
          Thank you for choosing DEYNOLD DANNY
        </h1>
        <p className="text-[16px] text-neutral-500 mb-6" style={font16}>
          Order Reference: <strong className="text-neutral-900">{completedOrder.orderNumber}</strong>
        </p>
        <div className="p-6 bg-neutral-50 border border-neutral-200/80 mb-8 text-left text-[16px] space-y-3" style={font16}>
          <div className="flex justify-between">
            <span className="text-neutral-500">Recipient:</span>
            <span className="text-neutral-900 font-medium">{completedOrder.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500">Delivery Address:</span>
            <span className="text-neutral-900 font-medium text-right max-w-xs">{completedOrder.address}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500">Total Charged:</span>
            <span className="text-neutral-900 font-medium">{completedOrder.total}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500">Courier Service:</span>
            <span className="text-neutral-900 font-medium">Bespoke Insured Express</span>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <a
            href={`/orders/track?order=${encodeURIComponent(completedOrder.orderNumber)}`}
            className="w-full sm:w-auto px-8 py-3.5 bg-neutral-900 text-white uppercase text-xs tracking-widest hover:bg-black transition-all flex items-center justify-center gap-2 font-medium"
            style={fontStyle}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s-8-4.5-8-11.8A8 8 0 0 1 12 2a8 8 0 0 1 8 8.2c0 7.3-8 11.8-8 11.8z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            Track Commission Shipment
          </a>
          <a
            href="/"
            className="w-full sm:w-auto px-8 py-3.5 border border-neutral-300 text-neutral-800 uppercase text-xs tracking-widest hover:border-black hover:text-black transition-all text-center font-medium"
            style={fontStyle}
          >
            Return to Storefront
          </a>
        </div>
      </div>
    );
  }

  // Empty Cart Screen
  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-24 px-6 text-center font-montserrat" style={fontStyle}>
        <h1 className="text-2xl font-light text-neutral-900 mb-3" style={fontStyle}>
          Your Shopping Bag is Empty
        </h1>
        <p className="text-[16px] text-neutral-500 mb-8" style={font16}>
          Select handcrafted garments from our collection before proceeding to checkout.
        </p>
        <a
          href="/"
          className="inline-block px-8 py-3.5 bg-neutral-900 text-white uppercase text-xs tracking-widest hover:bg-neutral-800 transition-colors"
          style={fontStyle}
        >
          Explore Collection
        </a>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16 font-montserrat" style={fontStyle}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left Column: Checkout Forms */}
        <div className="lg:col-span-7 space-y-8">
          {/* Step 1: Contact Information */}
          <div id="checkout-step-1" className="p-6 sm:p-8 border border-neutral-200/80 bg-white" style={font16}>
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100 mb-6">
              <span className="text-xs uppercase tracking-[0.2em] text-neutral-400 font-medium" style={fontStyle}>
                Step 1: Contact Information
              </span>
              {isAuthenticated && (
                <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-0.5 font-medium rounded" style={fontStyle}>
                  Verified Client
                </span>
              )}
            </div>

            {isAuthenticated ? (
              <div className="flex items-center justify-between flex-wrap gap-3 bg-neutral-50/80 border border-neutral-200 p-4 rounded-[4px]">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-neutral-400 block font-semibold leading-none mb-1">
                      Private Client Authenticated
                    </span>
                    <span className="text-[16px] text-neutral-900 font-semibold" style={font16}>
                      {email}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await logoutApi().catch(() => {});
                    clearClientSession();
                    setIsAuthenticated(false);
                    setOtpSent(false);
                    setOtp('');
                  }}
                  className="text-xs uppercase tracking-wider text-neutral-500 hover:text-black underline font-semibold cursor-pointer transition-colors"
                  style={fontStyle}
                >
                  Switch Account
                </button>
              </div>
            ) : !otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <p className="text-[16px] text-neutral-600 leading-relaxed" style={font16}>
                  Enter your email address to receive order updates and track your delivery.
                </p>
                <div className="flex gap-2">
                  <input
                    type="email"
                    aria-label="Email address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.com"
                    required
                    className="checkout-input flex-1 h-12 px-4 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white"
                    style={{ ...inputStyle }}
                  />
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="px-6 py-2.5 bg-neutral-900 text-white uppercase text-xs tracking-widest hover:bg-neutral-800 transition-colors disabled:opacity-50 rounded-[4px] font-bold"
                    style={fontStyle}
                  >
                    {isVerifying ? 'Sending...' : 'Send Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <p className="text-[16px] text-neutral-600" style={font16}>
                    We sent a 6-digit code to <strong className="text-neutral-900">{email}</strong>. Enter it below:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtp('');
                      setErrorMessage(null);
                    }}
                    className="text-xs uppercase tracking-wider text-neutral-900 hover:text-black underline font-semibold cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors"
                    style={fontStyle}
                  >
                    <svg className="w-3.5 h-3.5 text-neutral-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    Change email
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="6-digit verification code"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="123456"
                    required
                    className="checkout-input w-36 h-12 px-4 text-center tracking-[0.3em] text-[16px] text-neutral-900 bg-white"
                    style={{ ...inputStyle }}
                  />
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="px-6 py-2.5 bg-neutral-900 text-white uppercase text-xs tracking-widest hover:bg-neutral-800 transition-colors disabled:opacity-50 rounded-[4px] font-bold"
                    style={fontStyle}
                  >
                    {isVerifying ? 'Verifying...' : 'Confirm'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Step 2: Delivery Details (Directly Matching User's Reference Design) */}
          <div className="p-6 sm:p-8 border border-neutral-200/80 bg-white" style={font16}>
            <span className="text-xs uppercase tracking-[0.2em] text-neutral-400 font-medium block pb-4 border-b border-neutral-100 mb-6" style={fontStyle}>
              Step 2: Delivery Details
            </span>

            {/* Saved Addresses Section (Instant One-Click Re-use) */}
            {savedAddresses.length > 0 && (
              <div className="mb-6 pb-6 border-b border-neutral-200/80">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs uppercase tracking-wider text-neutral-600 font-semibold flex items-center gap-1.5" style={fontStyle}>
                    <svg className="w-3.5 h-3.5 text-neutral-900" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>
                    Saved Addresses ({savedAddresses.length})
                  </span>
                  {!isUsingNewAddress ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUsingNewAddress(true);
                        setSelectedAddressId(null);
                        setFirstName('');
                        setLastName('');
                        setAddress('');
                        setApartment('');
                        setCity('');
                        setProvince('');
                        setPostalCode('');
                        setPhone('');
                      }}
                      className="text-xs text-neutral-900 font-semibold hover:underline cursor-pointer transition-colors"
                      style={fontStyle}
                    >
                      + Deliver to another address
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUsingNewAddress(false);
                        if (savedAddresses.length > 0) {
                          applySavedAddress(savedAddresses[0]);
                        }
                      }}
                      className="text-xs text-neutral-900 font-semibold underline hover:text-black cursor-pointer transition-colors"
                      style={fontStyle}
                    >
                      ← Back to saved address
                    </button>
                  )}
                </div>

                {!isUsingNewAddress && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {savedAddresses.map((addr) => {
                      const isSelected = selectedAddressId === addr.id;
                      return (
                        <div
                          key={addr.id}
                          onClick={() => applySavedAddress(addr)}
                          className={`p-4 border rounded-[4px] cursor-pointer transition-all ${
                            isSelected
                              ? 'border-neutral-900 bg-neutral-50/70 shadow-sm ring-1 ring-neutral-900'
                              : 'border-neutral-200 hover:border-neutral-400 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <span className="text-[14px] font-bold text-neutral-900 truncate" style={fontStyle}>
                              {addr.fullName || `${addr.firstName} ${addr.lastName}`}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isSelected && (
                                <span className="text-[11px] bg-neutral-900 text-white px-2 py-0.5 rounded text-xs font-medium shrink-0">
                                  Selected
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => handleDeleteSavedAddress(e, addr.id)}
                                title="Remove saved address"
                                className="text-neutral-400 hover:text-red-600 p-0.5 transition-colors cursor-pointer"
                              >
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                                </svg>
                              </button>
                            </div>
                          </div>
                          <p className="text-[13px] text-neutral-600 line-clamp-2 leading-snug" style={fontStyle}>
                            {addr.address}{addr.apartment ? `, ${addr.apartment}` : ''}
                          </p>
                          <p className="text-[13px] text-neutral-500 mt-1" style={fontStyle}>
                            {addr.city}, {addr.province} {addr.postalCode}
                          </p>
                          <p className="text-[12px] text-neutral-400 mt-1 font-mono">
                            {addr.phone}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Top helper text from user's image with exact 16px font size */}
            <p className="text-[16px] text-neutral-600 mb-4" style={font16}>
              This will also be used as your billing address for this order.
            </p>

            {errorMessage && (
              <div
                role="alert"
                aria-live="assertive"
                className="p-3.5 mb-5 bg-red-50 border border-red-200 text-red-700 text-[14px] rounded-[4px]"
                style={fontStyle}
              >
                {errorMessage}
              </div>
            )}

            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-3.5">
              {/* Field 1: Country/Region Dropdown */}
              <div
                className="checkout-input relative border border-neutral-300 rounded-[4px] px-3.5 pt-2 pb-1.5 bg-white focus-within:border-black transition-colors"
                style={{
                  border: '1px solid #d4d4d4',
                  backgroundColor: '#ffffff',
                  borderRadius: '4px',
                  boxSizing: 'border-box'
                }}
              >
                <label
                  htmlFor="checkout-country"
                  className="block text-xs text-neutral-500 leading-tight select-none"
                  style={fontStyle}
                >
                  Country/Region
                </label>
                <select
                  id="checkout-country"
                  autoComplete="country-name"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full bg-transparent text-[16px] text-neutral-900 focus:outline-none appearance-none pr-8 cursor-pointer font-normal leading-tight pt-0.5"
                  style={font16}
                  aria-label="Country or Region"
                >
                  <option value="India">India</option>
                  <option value="Italy">Italy</option>
                  <option value="France">France</option>
                  <option value="United Kingdom">United Kingdom</option>
                  <option value="Germany">Germany</option>
                  <option value="Spain">Spain</option>
                  <option value="Switzerland">Switzerland</option>
                  <option value="United States">United States</option>
                  <option value="Canada">Canada</option>
                  <option value="United Arab Emirates">United Arab Emirates</option>
                  <option value="Japan">Japan</option>
                  <option value="Australia">Australia</option>
                </select>
                <svg
                  className="w-4 h-4 text-neutral-500 absolute right-3.5 bottom-2.5 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </div>

              {/* Row 2: First name & Last name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <input
                    type="text"
                    aria-label="First name"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First name"
                    required
                    className="checkout-input w-full h-12 px-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                </div>
                <div>
                  <input
                    type="text"
                    aria-label="Last name"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last name"
                    required
                    className="checkout-input w-full h-12 px-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                </div>
              </div>

              {/* Row 3: Address (with Live Autocomplete Dropdown + GPS Auto-Detect) */}
              <div ref={addressContainerRef} className="relative">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-neutral-500 font-medium" style={fontStyle}>
                    Street Address
                  </span>
                  <button
                    type="button"
                    onClick={handleDetectLocation}
                    disabled={isDetectingLocation}
                    className="text-xs text-neutral-900 hover:text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                    style={fontStyle}
                    title="Click to automatically detect your location via GPS"
                  >
                    {isDetectingLocation ? (
                      <>
                        <svg className="w-3.5 h-3.5 animate-spin text-neutral-900" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                        <span>Detecting location...</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5 text-neutral-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="7" />
                          <circle cx="12" cy="12" r="3" />
                          <line x1="12" y1="2" x2="12" y2="5" />
                          <line x1="12" y1="19" x2="12" y2="22" />
                          <line x1="2" y1="12" x2="5" y2="12" />
                          <line x1="19" y1="12" x2="22" y2="12" />
                        </svg>
                        <span className="underline">Use current location</span>
                      </>
                    )}
                  </button>
                </div>

                {locationNotice && (
                  <div className="mb-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-[4px] flex items-center justify-between" style={fontStyle}>
                    <span className="flex items-center gap-1.5">
                      <svg className="w-3.5 h-3.5 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      {locationNotice}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLocationNotice(null)}
                      className="text-emerald-700 hover:text-emerald-950 text-sm font-bold ml-2 cursor-pointer"
                    >
                      &times;
                    </button>
                  </div>
                )}
                <div className="relative">
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => handleAddressSearch(e.target.value)}
                    onFocus={() => {
                      if (addressSuggestions.length > 0) {
                        setShowAddressDropdown(true);
                      }
                    }}
                    placeholder="Address (Search village, mandal, street or PIN...)"
                    required
                    autoComplete="street-address"
                    className="checkout-input w-full h-12 pl-3.5 pr-10 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400">
                    {isLoadingAddress ? (
                      <svg className="w-4 h-4 animate-spin text-neutral-900" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                    )}
                  </div>
                </div>

                {/* Suggestions Dropdown */}
                {showAddressDropdown && addressSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-neutral-200 rounded-[4px] shadow-xl z-50 max-h-64 overflow-y-auto divide-y divide-neutral-100">
                    {addressSuggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectAddress(item)}
                        className="w-full text-left px-4 py-3 hover:bg-neutral-50 transition-colors flex items-start gap-3 cursor-pointer group"
                      >
                        <svg className="w-4 h-4 text-neutral-400 group-hover:text-black mt-1 shrink-0 transition-colors" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        <div className="flex-1 min-w-0">
                          <p className="text-[14px] font-semibold text-neutral-900 truncate" style={fontStyle}>
                            {item.title}
                          </p>
                          <p className="text-[12px] text-neutral-500 truncate" style={fontStyle}>
                            {item.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Row 4: Apartment, suite, etc. (optional) */}
              <div>
                <input
                  type="text"
                  aria-label="Apartment, suite, or floor"
                  autoComplete="address-line2"
                  value={apartment}
                  onChange={(e) => setApartment(e.target.value)}
                  placeholder="Apartment, suite, etc. (optional)"
                  className="checkout-input w-full h-12 px-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                  style={{ ...inputStyle }}
                />
              </div>

              {/* Row 5: Postal code, City, Province (3 columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <input
                    type="text"
                    aria-label="Postal code"
                    autoComplete="postal-code"
                    inputMode="numeric"
                    value={postalCode}
                    onChange={(e) => handlePostalCodeChange(e.target.value)}
                    placeholder="Postal code"
                    required
                    className="checkout-input w-full h-12 px-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                </div>
                <div>
                  <input
                    type="text"
                    aria-label="City"
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    required
                    className="checkout-input w-full h-12 px-3.5 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                </div>
                <div className="relative">
                  <select
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    required
                    className={`checkout-input w-full h-12 px-3.5 text-[16px] appearance-none bg-white pr-8 cursor-pointer transition-colors ${
                      province ? 'text-neutral-900' : 'text-neutral-500'
                    }`}
                    style={{ ...inputStyle }}
                    aria-label="State or Province"
                  >
                    <option value="" disabled>State / Province</option>
                    <optgroup label="India (States & Union Territories)">
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </optgroup>
                    <optgroup label="International">
                      {INTERNATIONAL_PROVINCES.map((pr) => (
                        <option key={pr} value={pr}>{pr}</option>
                      ))}
                    </optgroup>
                  </select>
                  <svg
                    className="w-4 h-4 text-neutral-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </div>
              </div>

              {/* Row 6: Phone (with help info ? icon) */}
              <div>
                <div className="relative">
                  <input
                    type="tel"
                    aria-label="Mobile phone number"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone"
                    required
                    className="checkout-input w-full h-12 pl-3.5 pr-10 text-[16px] text-neutral-900 placeholder:text-neutral-500 bg-white transition-colors"
                    style={{ ...inputStyle }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPhoneInfo(!showPhoneInfo)}
                    title="In case we need to contact you about your delivery"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-black transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                  </button>
                </div>
                {showPhoneInfo && (
                  <p className="text-[14px] text-neutral-500 mt-1 pl-1" style={fontStyle}>
                    In case we need to contact you about your order or courier delivery.
                  </p>
                )}
              </div>

              {/* Row 7: Checkbox: Save this information for next time */}
              <div className="pt-2">
                <label className="flex items-center gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveInfo}
                    onChange={(e) => setSaveInfo(e.target.checked)}
                    className="w-4 h-4 rounded-[4px] border-neutral-300 text-black focus:ring-black cursor-pointer"
                  />
                  <span className="text-[16px] text-neutral-900 font-normal" style={font16}>
                    Save this information for next time
                  </span>
                </label>
              </div>

              {/* Sandbox Test Mode Indicator (Testing Environment Only) */}
              {testModeEnabled && (
                <div className="p-3.5 rounded-[4px] bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  <strong className="uppercase tracking-wider font-semibold block mb-0.5">
                    Sandbox Testing Mode Active
                  </strong>
                  Orders placed right now are confirmed instantly without charging a real card, so you can test Order Placement, Order Tracking, and Admin Fulfilment end-to-end.
                </div>
              )}

              {/* Submit Button */}
              <div className="pt-5 space-y-2.5">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 bg-neutral-900 text-white uppercase text-[15px] font-bold tracking-widest hover:bg-neutral-800 transition-colors disabled:opacity-50 rounded-[4px]"
                  style={fontStyle}
                >
                  {isSubmitting
                    ? 'Reserving Stock & Authorizing...'
                    : testModeEnabled
                      ? 'Place Test Order (Sandbox)'
                      : 'Authorize & Place Order'}
                </button>
                <p className="text-[11px] text-neutral-500 text-center tracking-wide" style={fontStyle}>
                  Secured by Cashfree Payments · UPI, Cards &amp; Net Banking · 256-bit SSL Encrypted
                </p>
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Order Summary */}
        <div className="lg:col-span-5 bg-neutral-50/70 p-6 sm:p-8 border border-neutral-200/80 sticky top-24" style={fontStyle}>
          <span className="text-xs uppercase tracking-[0.2em] text-neutral-400 font-medium block pb-4 border-b border-neutral-200 mb-6" style={fontStyle}>
            Wardrobe Selection ({items.length})
          </span>

          <div className="divide-y divide-neutral-200 max-h-96 overflow-y-auto mb-6">
            {items.map((item, idx) => (
              <div key={idx} className="py-4 flex gap-4 items-center">
                <img
                  src={item.img}
                  alt={item.title}
                  className="w-16 h-20 object-cover bg-neutral-200 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="text-[15px] uppercase font-medium tracking-wide truncate text-neutral-900" style={fontStyle}>
                    {item.title}
                  </h4>
                  <p className="text-[13px] text-neutral-500 mt-0.5" style={fontStyle}>
                    Size: {item.size} &bull; Qty: {item.qty}
                  </p>
                  <p className="text-[15px] text-neutral-800 font-medium mt-1" style={fontStyle}>
                    {item.price}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Promotional Code Section */}
          <div className="pt-4 border-t border-neutral-200">
            {appliedCoupon ? (
              <div className="flex items-center justify-between bg-emerald-50/90 border border-emerald-200 px-3.5 py-2.5 rounded">
                <div className="flex items-center gap-2 min-w-0">
                  <svg className="w-4 h-4 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-[13px] text-emerald-900 font-medium truncate">
                    Code <strong className="font-semibold uppercase">{appliedCoupon.code}</strong> applied
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveCheckoutPromo}
                  className="text-[12px] text-neutral-500 hover:text-red-600 underline font-medium cursor-pointer bg-transparent border-none p-0 ml-3 shrink-0"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyCheckoutPromo} className="flex gap-2">
                <input
                  type="text"
                  aria-label="Promotional coupon code"
                  value={checkoutPromoCode}
                  onChange={(e) => setCheckoutPromoCode(e.target.value)}
                  placeholder="PROMO CODE"
                  className="flex-1 border border-neutral-300 px-3 py-2 text-xs uppercase tracking-wider focus:outline-none focus:border-black bg-white"
                  style={fontStyle}
                />
                <button
                  type="submit"
                  disabled={isApplyingPromo}
                  className="bg-black hover:bg-neutral-800 text-white px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                  style={fontStyle}
                >
                  {isApplyingPromo ? '...' : 'APPLY'}
                </button>
              </form>
            )}
            {promoError && (
              <p className="text-xs text-red-600 mt-2 font-medium" style={fontStyle}>
                {promoError}
              </p>
            )}
            {promoSuccess && (
              <p className="text-xs text-emerald-700 mt-2 font-medium" style={fontStyle}>
                {promoSuccess}
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-neutral-200 pt-4 text-[16px]" style={font16}>
            <div className="flex justify-between text-neutral-600" style={font16}>
              <span>Subtotal:</span>
              <span className="text-neutral-900 font-medium" style={font16}>
                ₹ {subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
              </span>
            </div>
            <div className="flex justify-between text-neutral-600" style={font16}>
              <span>Express Insured Shipping:</span>
              {shippingFee === 0 ? (
                <span className="text-emerald-700 font-medium" style={font16}>Complimentary</span>
              ) : (
                <span className="text-neutral-900 font-medium" style={font16}>
                  ₹ {shippingFee.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
                </span>
              )}
            </div>
            <div className="flex justify-between text-neutral-600" style={font16}>
              <span>VAT / GST:</span>
              <span style={font16}>Included</span>
            </div>
            {appliedCoupon && discount > 0 && (
              <div className="flex justify-between text-emerald-800 font-medium" style={font16}>
                <span className="flex items-center gap-1.5">
                  <span>Coupon ({appliedCoupon.code}):</span>
                  <button
                    type="button"
                    onClick={handleRemoveCheckoutPromo}
                    className="text-[12px] text-neutral-400 hover:text-red-600 ml-1 underline transition-colors cursor-pointer bg-transparent border-none p-0"
                    title="Remove coupon"
                  >
                    Remove
                  </button>
                </span>
                <span style={font16}>
                  - ₹ {discount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-neutral-300 pt-3 text-[18px] font-bold text-neutral-900" style={fontStyle}>
              <span>Total Payable:</span>
              <span>
                ₹ {totalPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CheckoutExperience;
