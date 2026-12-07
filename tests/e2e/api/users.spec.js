// tests/e2e/api/users.spec.js
// Registration API tests: email/mobile OTP, validation and signup endpoint.
//
// Env vars:
//   API_URL       base URL of the backend (default http://localhost:8008)
//   TEST_OTP      fixed OTP accepted by the TEST environment only (default 123456)
//   REQUIRE_API   set to "false" to skip (not fail) when the API is down, e.g. on a laptop
const { test, expect } = require('@playwright/test');

const API_URL = process.env.API_URL || 'http://localhost:8008';
const TEST_OTP = process.env.TEST_OTP || '123456';
const REQUIRE_API = process.env.REQUIRE_API !== 'false';

const ENDPOINTS = {
  email: '/api/v1/common/email',
  mobile: '/api/v1/common/mobile',
  signup: '/api/v1/users/signup',
};

// Unique data per run so tests never collide
const makeUser = () => ({
  email: `test_${Date.now()}_${Math.floor(Math.random() * 1e4)}@example.com`,
  mobile: 9876543210,
  password: 'Test@123',
  fullName: 'Test User',
});

// Small helpers keep the tests readable
const sendEmailOtp = (request, email) =>
  request.post(`${API_URL}${ENDPOINTS.email}`, {
    data: { email, action: 'generate', purpose: 'signup' },
  });

const sendMobileOtp = (request, mobile) =>
  request.post(`${API_URL}${ENDPOINTS.mobile}`, {
    data: { mobile, action: 'generate', purpose: 'signup' },
  });

test.describe('Registration API', () => {
  test.beforeAll(async ({ request }) => {
    // Fail loudly when the API is down, so CI never shows a false green run.
    let reachable = false;
    try {
      const res = await request.get(API_URL, { timeout: 3000 });
      reachable = res.status() < 500; // any non-5xx answer means the server is up
    } catch {
      reachable = false;
    }
    if (!reachable) {
      if (REQUIRE_API) {
        throw new Error(`API not reachable at ${API_URL}. Start it, or set REQUIRE_API=false to skip.`);
      }
      test.skip(true, `API not reachable at ${API_URL}`);
    }
  });

  test('sends an email OTP and returns a session id', async ({ request }) => {
    const user = makeUser();
    const res = await sendEmailOtp(request, user.email);

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveProperty('session_id');
    expect(typeof body.data.session_id).toBe('string');
  });

  test('sends a mobile OTP and returns a session id', async ({ request }) => {
    const user = makeUser();
    const res = await sendMobileOtp(request, user.mobile);

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveProperty('session_id');
  });

  test('rejects an invalid email address', async ({ request }) => {
    const res = await sendEmailOtp(request, 'not-an-email');

    // Validation errors should be 4xx, never 2xx or 5xx
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });

  test('rejects a wrong email OTP', async ({ request }) => {
    const user = makeUser();
    const sent = await sendEmailOtp(request, user.email);
    expect(sent.status()).toBe(200);
    const { session_id } = (await sent.json()).data;

    const res = await request.post(`${API_URL}${ENDPOINTS.email}`, {
      data: { email: user.email, action: 'verify', session_id, otp: '000000' },
    });

    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });

  test('verifies email and mobile OTP and returns verification tokens', async ({ request }) => {
    test.skip(!process.env.TEST_OTP, 'Set TEST_OTP (test environment only) to run OTP verification');

    const user = makeUser();

    const emailSent = await sendEmailOtp(request, user.email);
    expect(emailSent.status()).toBe(200);
    const emailSession = (await emailSent.json()).data.session_id;

    const mobileSent = await sendMobileOtp(request, user.mobile);
    expect(mobileSent.status()).toBe(200);
    const mobileSession = (await mobileSent.json()).data.session_id;

    const emailVerify = await request.post(`${API_URL}${ENDPOINTS.email}`, {
      data: { email: user.email, action: 'verify', session_id: emailSession, otp: TEST_OTP },
    });
    expect(emailVerify.status()).toBe(200);
    expect((await emailVerify.json()).data).toHaveProperty('email_verification_token');

    const mobileVerify = await request.post(`${API_URL}${ENDPOINTS.mobile}`, {
      data: { mobile: user.mobile, action: 'verify', session_id: mobileSession, otp: TEST_OTP },
    });
    expect(mobileVerify.status()).toBe(200);
    expect((await mobileVerify.json()).data).toHaveProperty('mobile_verification_token');
  });

  test('signup rejects a request without verification tokens', async ({ request }) => {
    const res = await request.post(`${API_URL}${ENDPOINTS.signup}`, {
      data: { test: true },
    });

    // The endpoint exists (not 404) and validation fails (4xx), without a server error
    expect(res.status()).not.toBe(404);
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });
});

// // tests/e2e/api/users.spec.js
// const { test, expect } = require('@playwright/test');

// let apiBaseUrl = '';
// let apiAvailable = false;
// let testUser = {
//   email: `test_${Date.now()}@example.com`,
//   mobile: '9876543210',
//   password: 'Test@123',
//   fullName: 'Test User'
// };

// // Helper to generate OTP (for testing)
// // Note: In real tests, you'd need to get OTP from database or test environment
// async function getOtpFromTestEnvironment(request, sessionId, type) {
//   // This is a placeholder - in reality, you'd need to:
//   // 1. Either use test OTPs (like '123456')
//   // 2. Or fetch OTP from database
//   // 3. Or use a test endpoint to get OTP
//   console.log(`⚠️ Need to get OTP for ${type} session: ${sessionId}`);
//   return '123456'; // Use test OTP if your system allows
// }

// test.beforeAll(async ({ request }) => {
//   // Get API base URL from environment
//   apiBaseUrl = process.env.API_URL || 'http://localhost:8008';
  
//   console.log('🔍 Checking API availability...');
  
//   // Try health check (your backend might not have /health)
//   try {
//     const healthResponse = await request.get(`${apiBaseUrl}/health`, { timeout: 3000 });
//     if (healthResponse.ok()) {
//       apiAvailable = true;
//       console.log('✅ API is running');
//     }
//   } catch (error) {
//     // Try without /api/v1
//     try {
//       const response = await request.get(`${apiBaseUrl}/health`, { timeout: 3000 });
//       if (response.ok()) {
//         apiAvailable = true;
//         console.log('✅ API is running');
//       }
//     } catch (e) {
//       // Check if we can at least reach the server
//       try {
//         const response = await request.get(apiBaseUrl, { timeout: 3000 });
//         if (response.ok() || response.status() === 404) {
//           apiAvailable = true;
//           console.log('✅ API server is reachable');
//         }
//       } catch (err) {
//         console.log('⚠️ Cannot reach API server');
//       }
//     }
//   }
  
//   if (!apiAvailable) {
//     console.log('⚠️ API not available - tests will be skipped');
//   }
// });

// test.describe('API Tests for Registration System', () => {

//   test('should send email OTP', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     const response = await request.post(`${apiBaseUrl}/api/v1/common/email`, {
//       data: {
//         email: testUser.email,
//         action: 'generate',
//         purpose: 'signup'
//       }
//     });
    
//     console.log(`Email OTP request status: ${response.status()}`);
    
//     // Check if endpoint exists (not 404)
//     expect(response.status()).not.toBe(404);
    
//     if (response.status() === 200) {
//       const data = await response.json();
//       expect(data).toHaveProperty('data');
//       expect(data.data).toHaveProperty('session_id');
//       console.log(`✅ Email OTP sent. Session ID: ${data.data.session_id}`);
//     } else {
//       console.log(`⚠️ Email OTP returned: ${response.status()}`);
//       // Don't fail the test - just warn
//     }
//   });

//   test('should send mobile OTP', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     const response = await request.post(`${apiBaseUrl}/api/v1/common/mobile`, {
//       data: {
//         mobile: parseInt(testUser.mobile, 10),
//         action: 'generate',
//         purpose: 'signup'
//       }
//     });
    
//     console.log(`Mobile OTP request status: ${response.status()}`);
    
//     expect(response.status()).not.toBe(404);
    
//     if (response.status() === 200) {
//       const data = await response.json();
//       expect(data).toHaveProperty('data');
//       expect(data.data).toHaveProperty('session_id');
//       console.log(`✅ Mobile OTP sent. Session ID: ${data.data.session_id}`);
//     } else {
//       console.log(`⚠️ Mobile OTP returned: ${response.status()}`);
//     }
//   });

//   test('should upload a file', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     // Create a test file (this is a simplification)
//     // In real tests, you'd need to create a proper multipart/form-data request
//     console.log('⚠️ File upload testing requires multipart/form-data');
//     console.log('💡 This test needs special handling for file uploads');
    
//     // Skip file upload test for now
//     test.skip('File upload test needs special implementation');
//   });

//   test('should complete full user registration flow', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     console.log('🔄 Starting full registration flow...');
    
//     // Step 1: Send email OTP
//     let emailSessionId = '';
//     const emailResponse = await request.post(`${apiBaseUrl}/api/v1/common/email`, {
//       data: {
//         email: testUser.email,
//         action: 'generate',
//         purpose: 'signup'
//       }
//     });
    
//     if (emailResponse.status() === 200) {
//       const emailData = await emailResponse.json();
//       emailSessionId = emailData.data.session_id;
//       console.log(`✅ Email OTP sent: ${emailSessionId}`);
//     } else {
//       console.log(`⚠️ Email OTP failed: ${emailResponse.status()}`);
//       test.skip('Email OTP failed - cannot proceed');
//       return;
//     }
    
//     // Step 2: Send mobile OTP
//     let mobileSessionId = '';
//     const mobileResponse = await request.post(`${apiBaseUrl}/api/v1/common/mobile`, {
//       data: {
//         mobile: parseInt(testUser.mobile, 10),
//         action: 'generate',
//         purpose: 'signup'
//       }
//     });
    
//     if (mobileResponse.status() === 200) {
//       const mobileData = await mobileResponse.json();
//       mobileSessionId = mobileData.data.session_id;
//       console.log(`✅ Mobile OTP sent: ${mobileSessionId}`);
//     } else {
//       console.log(`⚠️ Mobile OTP failed: ${mobileResponse.status()}`);
//       test.skip('Mobile OTP failed - cannot proceed');
//       return;
//     }
    
//     // Step 3: Verify email OTP
//     // Note: You'd need to get the actual OTP from your test database or use a test OTP
//     const testOtp = '123456'; // Use if your system allows test OTPs
    
//     const verifyEmailResponse = await request.post(`${apiBaseUrl}/api/v1/common/email`, {
//       data: {
//         email: testUser.email,
//         action: 'verify',
//         session_id: emailSessionId,
//         otp: testOtp
//       }
//     });
    
//     let emailVerificationToken = '';
//     if (verifyEmailResponse.status() === 200) {
//       const verifyData = await verifyEmailResponse.json();
//       emailVerificationToken = verifyData.data.email_verification_token;
//       console.log(`✅ Email verified: ${emailVerificationToken}`);
//     } else {
//       console.log(`⚠️ Email verification failed: ${verifyEmailResponse.status()}`);
//       // Don't skip, try to continue if using test OTPs
//     }
    
//     // Step 4: Verify mobile OTP
//     const verifyMobileResponse = await request.post(`${apiBaseUrl}/api/v1/common/mobile`, {
//       data: {
//         mobile: parseInt(testUser.mobile, 10),
//         action: 'verify',
//         session_id: mobileSessionId,
//         otp: testOtp
//       }
//     });
    
//     let mobileVerificationToken = '';
//     if (verifyMobileResponse.status() === 200) {
//       const verifyData = await verifyMobileResponse.json();
//       mobileVerificationToken = verifyData.data.mobile_verification_token;
//       console.log(`✅ Mobile verified: ${mobileVerificationToken}`);
//     } else {
//       console.log(`⚠️ Mobile verification failed: ${verifyMobileResponse.status()}`);
//     }
    
//     // Step 5: Complete registration
//     // Note: This would fail without proper verification tokens
//     // Skip actual registration for now
//     console.log('ℹ️ Full registration requires valid OTPs from test environment');
//     console.log('💡 This test verifies the API endpoints exist and are reachable');
    
//     // At least verify the signup endpoint exists
//     const signupEndpointTest = await request.post(`${apiBaseUrl}/api/v1/users/signup`, {
//       data: {
//         // Minimal data to test endpoint
//         test: true
//       }
//     });
    
//     // If we get 400 or 422, the endpoint exists (validation failed)
//     // If we get 404, the endpoint doesn't exist
//     console.log(`Signup endpoint test: ${signupEndpointTest.status()}`);
    
//     if (signupEndpointTest.status() === 404) {
//       console.log('❌ Signup endpoint not found!');
//       expect(signupEndpointTest.status()).not.toBe(404);
//     } else {
//       console.log('✅ Signup endpoint exists (returned validation error)');
//     }
//   });

//   test('should test API connectivity', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     // Test if API is reachable
//     const response = await request.get(apiBaseUrl);
//     console.log(`API Base URL response: ${response.status()}`);
    
//     // Any response (except connection refused) means API is running
//     expect(response.status()).toBeDefined();
//     console.log('✅ API is reachable');
//   });

//   test('should find registration endpoints', async ({ request }) => {
//     if (!apiAvailable) {
//       test.skip('API not available - skipping test');
//       return;
//     }
    
//     console.log('\n🔍 Checking registration endpoints...\n');
    
//     const endpoints = [
//       '/api/v1/common/email',
//       '/api/v1/common/mobile',
//       '/api/v1/common/upload-image',
//       '/api/v1/users/signup'
//     ];
    
//     const results = {};
    
//     for (const endpoint of endpoints) {
//       try {
//         // Test POST endpoint with minimal data
//         const response = await request.post(`${apiBaseUrl}${endpoint}`, {
//           data: { test: true },
//           timeout: 3000
//         });
        
//         results[endpoint] = {
//           status: response.status(),
//           exists: response.status() !== 404
//         };
        
//         const status = response.status() !== 404 ? '✅' : '❌';
//         console.log(`  ${status} ${endpoint}: ${response.status()}`);
//       } catch (error) {
//         results[endpoint] = {
//           status: 'error',
//           exists: false
//         };
//         console.log(`  ❌ ${endpoint}: ${error.message}`);
//       }
//     }
    
//     // Count working endpoints
//     const working = Object.values(results).filter(r => r.exists).length;
//     console.log(`\n📊 ${working}/${Object.keys(endpoints).length} endpoints are accessible`);
    
//     // At least some endpoints should work
//     expect(working).toBeGreaterThan(0);
//   });
// });

// // Separate test for health check
// test.describe('API Health Check', () => {
//   test('should check API health', async ({ request }) => {
//     const baseUrl = process.env.API_URL || 'http://localhost:8008';
    
//     // Try common health endpoints
//     const healthEndpoints = [
//       '/health',
//       '/api/health',
//       '/api/v1/health',
//       '/status',
//       '/ping'
//     ];
    
//     let foundHealthEndpoint = false;
    
//     for (const endpoint of healthEndpoints) {
//       try {
//         const response = await request.get(`${baseUrl}${endpoint}`, { timeout: 2000 });
//         if (response.ok()) {
//           foundHealthEndpoint = true;
//           console.log(`✅ Health endpoint found: ${endpoint}`);
//           console.log(`   Status: ${response.status()}`);
//           const data = await response.json();
//           console.log(`   Response: ${JSON.stringify(data).substring(0, 100)}...`);
//           break;
//         }
//       } catch (error) {
//         // Continue trying
//       }
//     }
    
//     if (!foundHealthEndpoint) {
//       console.log('⚠️ No health endpoint found, but API might still be running');
//       // If the server is running, it will return something (even 404)
//       try {
//         const response = await request.get(baseUrl, { timeout: 3000 });
//         if (response.status() !== 404) {
//           console.log(`✅ Server is running (status: ${response.status()})`);
//         }
//       } catch (error) {
//         console.log('❌ Server is not reachable');
//         test.skip('API not available');
//       }
//     }
//   });
// });
