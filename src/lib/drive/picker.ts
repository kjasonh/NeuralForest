import type { DriveFile } from '@/lib/import/files'
import { DriveError, pickerAccess } from './client'

/*
 * 구글의 파일 선택 창입니다. 여기서 직접 고른 파일만 앱이 읽을 수 있게 됩니다. (IN-09, ST-03)
 */

interface PickedDoc {
  id: string
  name: string
  mimeType: string
  sizeBytes?: number | string
}
interface PickerResult {
  action: string
  docs?: PickedDoc[]
}
/** 쓰는 것만 적은 구글 Picker의 모양 */
interface DocsView {
  setIncludeFolders(on: boolean): DocsView
  setParent(id: string): DocsView
  setMode(mode: string): DocsView
}
interface Picker {
  setVisible(on: boolean): void
  dispose(): void
}
interface PickerBuilder {
  addView(view: DocsView): PickerBuilder
  enableFeature(feature: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setDeveloperKey(key: string): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
  setOrigin(origin: string): PickerBuilder
  setLocale(locale: string): PickerBuilder
  setTitle(title: string): PickerBuilder
  setCallback(done: (result: PickerResult) => void): PickerBuilder
  build(): Picker
}
interface PickerApi {
  PickerBuilder: new () => PickerBuilder
  DocsView: new () => DocsView
  DocsViewMode: { LIST: string }
  Feature: { MULTISELECT_ENABLED: string }
}
interface GoogleWindow {
  gapi?: { load(name: string, handlers: { callback: () => void; onerror: () => void }): void }
  google?: { picker?: PickerApi }
}

const SCRIPT = 'https://apis.google.com/js/api.js'
let loading: Promise<PickerApi> | null = null

/** 처음 쓸 때만 구글의 코드를 불러옵니다. 실패하면 다음에 다시 합니다. */
function loadPicker(): Promise<PickerApi> {
  loading ??= new Promise<PickerApi>((resolve, reject) => {
    const page = window as unknown as GoogleWindow
    const fail = () => reject(new DriveError('failed'))
    const script = document.createElement('script')
    script.src = SCRIPT
    script.onerror = fail
    script.onload = () =>
      page.gapi
        ? page.gapi.load('picker', {
            callback: () => (page.google?.picker ? resolve(page.google.picker) : fail()),
            onerror: fail,
          })
        : fail()
    document.head.append(script)
  }).catch((error) => {
    loading = null
    throw error
  })
  return loading
}

/** 선택 창이 준 것을 넣을 파일로 바꿉니다. */
export function toDriveFile({ id, name, mimeType, sizeBytes }: PickedDoc): DriveFile {
  const shown = mimeType.startsWith('application/vnd.google-apps.')
    ? // 구글 문서나 바로가기는 이름이 .pdf로 끝나도 PDF가 아닙니다.
      `${name} (구글 문서)`
    : mimeType === 'application/pdf' && !/\.pdf$/i.test(name)
      ? `${name}.pdf`
      : name
  return { driveFileId: id, name: shown, size: Number(sizeBytes) || 0 }
}

/** 파일 선택 창을 띄우고 고른 파일을 돌려줍니다. 고르지 않고 닫으면 빈 목록입니다. */
export async function pickDriveFiles(): Promise<DriveFile[]> {
  const [api, access] = await Promise.all([loadPicker(), pickerAccess()])
  const view = () => new api.DocsView().setMode(api.DocsViewMode.LIST)
  return new Promise((resolve, reject) => {
    const picker = new api.PickerBuilder()
      // 첫 탭은 폴더를 따라 들어가고, 둘째 탭은 모든 파일에서 찾습니다.
      .addView(view().setIncludeFolders(true).setParent('root'))
      .addView(view())
      .enableFeature(api.Feature.MULTISELECT_ENABLED)
      .setAppId(access.appId)
      .setDeveloperKey(access.key)
      .setOAuthToken(access.accessToken)
      .setOrigin(window.location.origin)
      .setLocale('ko')
      .setTitle('넣을 PDF와 MD 파일을 고르세요')
      .setCallback(({ action, docs = [] }) => {
        if (action === 'loaded') return
        if (action === 'picked') resolve(docs.map(toDriveFile))
        else if (action === 'cancel') resolve([])
        else reject(new DriveError('failed'))
        picker.dispose()
      })
      .build()
    picker.setVisible(true)
  })
}
