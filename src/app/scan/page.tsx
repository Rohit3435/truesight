"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, User, Loader2, AlertCircle, Shield, Search, Lock, CheckCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { PlatformIcon } from "@/components/platform-icon";

export default function ScanPage() {
  const [name, setName] = useState("");
  const [profileUrls, setProfileUrls] = useState({ instagram: "", linkedin: "", x: "" });
  const [isConsent, setIsConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [collectionJobs, setCollectionJobs] = useState<Array<{ platform: string; status: string; message: string }>>([]);
  const [canUseAvailable, setCanUseAvailable] = useState(false);
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    void processSubmission();
  };
  
  const processSubmission = async (useAvailable = false) => {
    if (!isConsent) {
      setError("Please confirm that you agree to the Terms of Service");
      return;
    }

    const inputs = (Object.entries(profileUrls) as Array<["instagram" | "linkedin" | "x", string]>)
      .filter(([, profileUrl]) => profileUrl.trim())
      .map(([selectedPlatform, profileUrl]) => ({ platform: selectedPlatform, profileUrl: profileUrl.trim() }));
    if (!inputs.length) { setError("Enter at least one Instagram, LinkedIn, or X profile URL."); return; }

    // Show loading state
    setIsSubmitting(true);

    try {
      const guestConfig = await fetch("/api/dev/guest/config", { cache: "no-store" }).then((response) => response.json() as Promise<{ enabled?: boolean }>);
      if (guestConfig.enabled === true) {
        const response = await fetch("/api/dev/guest/social", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputs, useAvailable }),
        });
        const result = await response.json() as { jobId?: string; guestToken?: string; error?: string; jobs?: typeof collectionJobs; canUseAvailable?: boolean };
        if (result.jobs) setCollectionJobs(result.jobs);
        setCanUseAvailable(result.canUseAvailable === true);
        if (!response.ok || !result.jobId || !result.guestToken) throw new Error(result.error ?? "Could not start the guest analysis.");
        sessionStorage.removeItem("identityScanData");
        sessionStorage.removeItem("scanData");
        sessionStorage.setItem("guestScanData", JSON.stringify({ jobId: result.jobId, guestToken: result.guestToken }));
        router.push("/scanning");
        return;
      }
      // The browser sends no provider credentials. The API route starts the
      // server-side Bright Data job and returns a database job ID for polling.
      const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
      if (!session) throw new Error("Sign in before starting an analysis.");
      const response = await fetch("/api/social", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ inputs, useAvailable }),
      });
      const result = await response.json() as { jobId?: string; error?: string; jobs?: typeof collectionJobs; canUseAvailable?: boolean };
      if (result.jobs) setCollectionJobs(result.jobs);
      setCanUseAvailable(result.canUseAvailable === true);
      if (!response.ok || !result.jobId) throw new Error(result.error ?? "Could not start the analysis.");
      sessionStorage.removeItem("identityScanData");
      sessionStorage.removeItem("guestScanData");
      sessionStorage.setItem('scanData', JSON.stringify({ jobId: result.jobId }));
      router.push("/scanning");
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Could not start the analysis.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-br from-purple-100 to-pink-100">
      {/* Animated background elements */}
      <div className="absolute top-40 left-1/4 w-64 h-64 bg-purple-400/30 rounded-full blur-3xl animate-float"></div>
      <div className="absolute top-60 right-1/3 w-80 h-80 bg-purple-800/20 rounded-full blur-3xl animate-float" style={{ animationDelay: '3s' }}></div>
      <div className="absolute bottom-20 right-1/4 w-96 h-96 bg-pink-400/30 rounded-full blur-3xl animate-float" style={{ animationDelay: '2s' }}></div>
      
      <div className="container mx-auto px-4 py-24">
        <motion.div 
          className="max-w-3xl mx-auto relative"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {/* Decorative elements */}
          <div className="absolute -top-20 -left-20 w-40 h-40 border-4 border-purple-200 rounded-full opacity-20"></div>
          <div className="absolute -bottom-10 -right-10 w-28 h-28 border-4 border-pink-200 rounded-full opacity-20"></div>
          {/* Header with navigation */}
          <div className="mb-8 flex items-center">
            <Link href="/" className="flex items-center text-purple-600 hover:text-purple-800 transition-colors">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Home
            </Link>
            <div className="ml-auto flex items-center space-x-4">
              <Badge variant="outline" className="bg-purple-600/20 border-purple-400 text-purple-800 font-medium">
                <Shield className="h-3 w-3 mr-1" />
                AI-Powered
              </Badge>
              <Badge variant="outline" className="bg-pink-500/20 border-pink-400 text-pink-700 font-medium">
                <Lock className="h-3 w-3 mr-1" />
                Private & Secure
              </Badge>
            </div>
          </div>
          
          {/* Title and description */}
          <motion.div 
            className="mb-8"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <h1 className="text-3xl md:text-4xl font-bold mb-2 bg-gradient-to-r from-purple-800 via-purple-600 to-pink-500 text-transparent bg-clip-text">Start Your Profile Scan</h1>
            <p className="text-purple-800 text-lg">
              Understand public profile information through source-backed findings.
            </p>
          </motion.div>

          {/* Main card with form */}
          <Card className="p-8 shadow-xl border-2 border-purple-300 overflow-hidden relative bg-white/80 backdrop-blur-sm rounded-xl">
            {/* Accent circles */}
            <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/30 rounded-full"></div>
            <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-pink-500/30 rounded-full"></div>
            <div className="absolute top-1/2 right-1/2 w-60 h-60 bg-purple-800/10 rounded-full"></div>
            
            <div className="relative z-10">
              {/* Error Message */}
              {error && (
                <motion.div 
                  className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6 flex items-center gap-2"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                >
                  <AlertCircle className="h-5 w-5" />
                  <p>{error}</p>
                </motion.div>
              )}

              {collectionJobs.length > 0 && <div className="mb-4 space-y-2" role="status">{collectionJobs.map(job => <p key={job.platform} className="text-sm text-amber-900">{job.platform}: {job.status}: {job.message}</p>)}{canUseAvailable && <Button type="button" disabled={isSubmitting} onClick={() => processSubmission(true)}>Continue with cached profiles only</Button>}</div>}
              {/* Form */}
              <motion.form 
                className="space-y-6" 
                onSubmit={handleSubmit}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.2 }}
              >
                {/* Name/Handle */}
                <div className="space-y-2">
                  <label htmlFor="nameHandle" className="block text-sm font-medium text-purple-900">
                    Report label (optional)
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-purple-600" />
                    <Input
                      id="nameHandle"
                      placeholder="Enter name or username"
                      className="pl-10 border-purple-300 focus:border-purple-500 focus-visible:ring-purple-500"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Profiles are matched using their URLs and available public information.
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium text-purple-900">Profile URLs: enter any one, two or three</p>
                  {(["instagram", "linkedin", "x"] as const).map((selectedPlatform) => (
                    <label key={selectedPlatform} className="block text-sm capitalize text-purple-800">
                      <span className="mb-1 flex items-center gap-2"><PlatformIcon platform={selectedPlatform} className="h-4 w-4" />{selectedPlatform === "x" ? "X/Twitter" : selectedPlatform} profile URL</span>
                      <Input
                        type="url"
                        placeholder={`https://${selectedPlatform === "linkedin" ? "www.linkedin.com/in" : `${selectedPlatform}.com`}/username`}
                        value={profileUrls[selectedPlatform]}
                        onChange={(event) => { setProfileUrls((current) => ({ ...current, [selectedPlatform]: event.target.value })); setCollectionJobs([]); setCanUseAvailable(false); }}
                        className="mt-1 border-purple-300"
                      />
                    </label>
                  ))}
                </div>
                
                {/* Privacy Info */}
                <Card className="p-4 bg-gradient-to-r from-purple-50 to-pink-50 border border-purple-200 mt-6">
                  <div className="flex items-start gap-3">
                    <div className="h-8 w-8 bg-purple-100 rounded-full flex items-center justify-center mt-0.5 flex-shrink-0">
                      <Lock className="h-4 w-4 text-purple-700" />
                    </div>
                    <div>
                      <h3 className="font-medium text-sm mb-1 text-purple-900">Privacy Guaranteed</h3>
                      <p className="text-xs text-purple-700 leading-relaxed">
                        TrueSight only analyzes publicly available information. No private messages or data behind login screens are accessed.
                        All information is processed securely and your search is not shared with the profile owner.
                      </p>
                    </div>
                  </div>
                </Card>

                {/* Consent Checkbox */}
                <div className="flex items-start space-x-3 pt-3">
                  <input 
                    id="consent" 
                    type="checkbox" 
                    className="h-4 w-4 mt-1 border-2 border-purple-400 rounded bg-white checked:bg-purple-600"
                    checked={isConsent}
                    onChange={(e) => setIsConsent(e.target.checked)}
                    required
                  />
                  <label htmlFor="consent" className="text-sm text-purple-800">
                    I confirm that this scan uses only publicly available data and complies with
                    <Link href="/terms" className="text-purple-600 hover:text-pink-600 hover:underline ml-1">
                      Terms of Service
                    </Link>.
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-3 pt-6">
                  <Button 
                    className="flex-1 bg-gradient-to-r from-purple-800 via-purple-600 to-pink-500 hover:from-purple-900 hover:via-purple-700 hover:to-pink-600 text-white shadow-lg shadow-purple-500/20 py-6 text-lg" 
                    type="submit"
                    disabled={isSubmitting}

                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                        Preparing Scan...
                      </>
                    ) : (
                      <>
                        <Search className="mr-2 h-5 w-5" />
                        Run Scan
                      </>
                    )}
                  </Button>
                  <Button variant="outline" onClick={() => router.push("/")} type="button" className="flex-1 border-2 border-purple-400 text-purple-800 hover:bg-purple-50 hover:border-purple-500" disabled={isSubmitting}>
                    Cancel
                  </Button>
                </div>
              </motion.form>
              
              {/* Scan Features */}
              <motion.div 
                className="grid grid-cols-2 gap-3 mt-8 pt-8 border-t border-purple-300"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
              >
                <div className="flex items-center gap-2 bg-gradient-to-r from-purple-50 to-purple-100 p-2 rounded-lg">
                  <div className="h-6 w-6 bg-purple-200 rounded-full flex items-center justify-center">
                    <CheckCircle className="h-3.5 w-3.5 text-purple-700" />
                  </div>
                  <span className="text-xs font-medium text-purple-900">Identity Verification</span>
                </div>
                <div className="flex items-center gap-2 bg-gradient-to-r from-pink-50 to-pink-100 p-2 rounded-lg">
                  <div className="h-6 w-6 bg-pink-200 rounded-full flex items-center justify-center">
                    <CheckCircle className="h-3.5 w-3.5 text-pink-700" />
                  </div>
                  <span className="text-xs font-medium text-pink-900">Public Activities</span>
                </div>
                <div className="flex items-center gap-2 bg-gradient-to-r from-pink-50 to-pink-100 p-2 rounded-lg">
                  <div className="h-6 w-6 bg-pink-200 rounded-full flex items-center justify-center">
                    <CheckCircle className="h-3.5 w-3.5 text-pink-700" />
                  </div>
                  <span className="text-xs font-medium text-pink-900">Content Themes</span>
                </div>
                <div className="flex items-center gap-2 bg-gradient-to-r from-purple-50 to-purple-100 p-2 rounded-lg">
                  <div className="h-6 w-6 bg-purple-200 rounded-full flex items-center justify-center">
                    <CheckCircle className="h-3.5 w-3.5 text-purple-700" />
                  </div>
                  <span className="text-xs font-medium text-purple-900">Source Citations</span>
                </div>
              </motion.div>
            </div>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
