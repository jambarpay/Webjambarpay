import { ApiHttpError } from '../../../core/http/models/api-http.error';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { PARTNER_TYPES } from '../../restaurants/domain/restaurant.model';
import { RegisterComponent } from './register.component';

describe('Public partner registration', () => {
  let post: jasmine.Spy;
  let route: { snapshot: { queryParamMap: ReturnType<typeof convertToParamMap> } };

  beforeEach(() => {
    post = jasmine.createSpy('post').and.returnValue(of({ data: { id: 'test-user' } }));
    route = { snapshot: { queryParamMap: convertToParamMap({ type: 'restaurant' }) } };
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: BackendApiClient, useValue: { post, get: () => of({ version: 'v1', content: 'Conditions de test uniquement.', publishedAt: '2026-12-28T00:00:00Z' }) } },
      ],
    });
    TestBed.overrideComponent(RegisterComponent, { set: { template: '', imports: [] } });
  });

  function component(): RegisterComponent {
    const result = TestBed.createComponent(RegisterComponent).componentInstance;
    Object.assign(result.form, {
      companyName: 'Partenaire Test', email: 'awa@example.org', phone: '+221 77 000 11 22',
      hrManager: 'Awa Ndiaye', location: 'Grand Yoff', city: 'Dakar',
      password: 'ExamplePassword123', confirmPassword: 'ExamplePassword123',
      district: 'Grand Yoff', payoutOperator: 'WAVE', payoutPhoneNumber: '770001122', termsAccepted: true, phoneOtp: '123456',
    });
    result.codeSentTo.set('770001122');
    return result;
  }

  it('does not create an account when continuing from category selection', async () => {
    const form = component();
    await form.onSubmit();
    expect(form.registrationStep()).toBe(2);
    expect(post).not.toHaveBeenCalled();
  });

  for (const category of PARTNER_TYPES) {
    it(`forwards ${category.value} without changing the owner role`, async () => {
      const form = component();
      form.form.partnerType = category.value;
      form.continueToDetails();
      await form.onSubmit();
      expect(post).toHaveBeenCalledOnceWith('auth/register/organization', jasmine.objectContaining({
        role: 'RESTAURANT', partnerType: category.value, organizationName: 'Partenaire Test',
        phoneNumber: '770001122', firstName: 'Awa', lastName: 'Ndiaye',
      }));
      expect(form.successMessage()).toContain('compte partenaire');
    });
  }

  it('preserves entered information when changing category', async () => {
    const form = component();
    form.continueToDetails();
    form.backToCategory();
    form.form.partnerType = 'MARKET';
    form.continueToDetails();
    expect(form.form.companyName).toBe('Partenaire Test');
    expect(form.form.password).toBe('ExamplePassword123');
    await form.onSubmit();
    expect(post).toHaveBeenCalledOnceWith('auth/register/organization', jasmine.objectContaining({ partnerType: 'MARKET' }));
  });

  it('does not submit incorrect password confirmations', async () => {
    const form = component();
    form.continueToDetails();
    form.form.confirmPassword = 'DifferentPassword123';
    await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
    expect(form.confirmPasswordError).toContain('ne correspondent pas');
  });

  it('prevents double submission while pending and after success', async () => {
    const response = new Subject<{ data: { id: string } }>();
    post.and.returnValue(response);
    const form = component();
    form.continueToDetails();
    const submission = form.onSubmit();
    expect(form.submitting()).toBeTrue();
    await form.onSubmit();
    form.backToCategory();
    expect(form.registrationStep()).toBe(2);
    expect(post).toHaveBeenCalledTimes(1);
    response.next({ data: { id: 'created' } });
    response.complete();
    await submission;
    await form.onSubmit();
    expect(form.submitting()).toBeFalse();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('keeps entered information and permits retry after a server error', async () => {
    post.and.returnValue(throwError(() => new ApiHttpError('Inscription indisponible.', 409, 'CONFLICT', null, {})));
    const form = component();
    form.form.partnerType = 'SHOP';
    form.continueToDetails();
    await form.onSubmit();
    expect(form.errorMessage()).toBe('Inscription indisponible.');
    expect(form.submitting()).toBeFalse();
    expect(form.successMessage()).toBe('');
    expect(form.form.partnerType).toBe('SHOP');
    post.and.returnValue(of({ data: { id: 'created' } }));
    form.form.termsAccepted = true;
    await form.onSubmit();
    expect(post).toHaveBeenCalledTimes(2);
    expect(form.successMessage()).toContain('compte partenaire');
  });

  it('keeps enterprise registration independent of partner categories', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ type: 'enterprise' });
    const form = component();
    Object.assign(form.form, { sector: 'Services', employeeCount: '5', ninea: 'SN-DKR-123456' });
    await form.onSubmit();
    expect(post).toHaveBeenCalledOnceWith('auth/register/organization', jasmine.objectContaining({ role: 'ENTREPRISE' }));
    expect(post.calls.mostRecent().args[1].partnerType).toBeUndefined();
  });
  it('requires unchecked consent, a verified phone code and valid payout details', async () => {
    const form = component();
    form.continueToDetails();
    form.form.termsAccepted = false;
    await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
    form.form.termsAccepted = true;
    form.form.payoutPhoneNumber = '';
    await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
    form.form.payoutPhoneNumber = '770001122';
    form.form.phone = '770009999';
    await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
    form.form.phone = '770001122';
    form.terms.set(null);
    await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends a phone code through the configured channel without creating an account', async () => {
    post.and.returnValue(of({ data: { channel: 'SMS' } }));
    const form = component();
    await form.sendPhoneCode();
    expect(post).toHaveBeenCalledOnceWith('auth/register/organization/send-code', { phoneNumber: '770001122' });
    expect(form.codeMessage()).toContain('SMS');
    expect(form.form.phoneOtp).toBe('');
  });

  it('keeps NINEA optional but rejects malformed nonempty NINEA', async () => {
    const form = component(); form.continueToDetails();
    form.form.ninea = 'bad'; await form.onSubmit();
    expect(post).not.toHaveBeenCalled();
    form.form.ninea = ''; await form.onSubmit();
    expect(post).toHaveBeenCalledOnceWith('auth/register/organization', jasmine.objectContaining({
      payoutOperator: 'WAVE', payoutPhoneNumber: '770001122', termsAccepted: true, termsVersion: 'v1', phoneOtp: '123456',
    }));
    expect(post.calls.mostRecent().args[1].registrationNumber).toBeUndefined();
  });

});
