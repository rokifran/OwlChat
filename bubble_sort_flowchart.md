# Diagram Flowchart — Algoritma Bubble Sort

## 🔄 Flowchart

```mermaid
flowchart TD
    A([Mulai]) --> B[/"Input array A dengan n elemen"/]
    B --> C["i = 0"]
    C --> D{"i < n − 1 ?"}
    D -- "Tidak" --> X[/"Tampilkan array A (terurut)"/]
    X --> E([Selesai])
    D -- "Ya" --> F["swap = false<br>j = 0"]
    F --> G{"j < n − i − 1 ?"}
    G -- "Ya" --> J{"A[ j ] > A[ j+1 ] ?"}
    J -- "Ya" --> K["Tukar A[ j ] ↔ A[ j+1 ]<br>swap = true"]
    K --> L["j = j + 1"]
    J -- "Tidak" --> L
    L --> G
    G -- "Tidak" --> H{"swap == true ?"}
    H -- "Ya" --> I["i = i + 1"]
    I --> D
    H -- "Tidak<br>(sudah terurut)" --> X
```

## 📋 Penjelasan Langkah

1. **Mulai** → masukkan array `A` dengan `n` elemen.
2. **Loop luar** (`i`): berjalan dari `0` sampai `n − 2`, karena setiap pass memindahkan satu elemen terbesar ke posisi akhir.
3. **Loop dalam** (`j`): membandingkan pasangan elemen bersebelahan dari `A[0]` sampai `A[n − i − 2]`.
4. **Bandingkan**: jika `A[j] > A[j+1]` → **tukar** kedua nilai dan catat `swap = true`.
5. Setelah satu pass selesai:
   - Jika ada penukaran (`swap == true`) → lanjut ke pass berikutnya (`i = i + 1`).
   - Jika **tidak ada** penukaran sama sekali → array sudah terurut, **berhenti lebih awal** (optimasi *early exit*).
6. **Tampilkan** array hasil dan **selesai**.

## 🧮 Pseudocode

```
procedure BUBBLE_SORT(A, n)
    for i ← 0 to n − 2 do
        swap ← false
        for j ← 0 to n − i − 2 do
            if A[j] > A[j+1] then
                tukar A[j] ↔ A[j+1]
                swap ← true
            end if
        end for
        if swap == false then
            break   // array sudah terurut
        end if
    end for
end procedure
```

## 🔍 Contoh Proses (array: [5, 1, 4, 2, 8])

| Pass | Keadaan array | Keterangan |
|------|---------------|------------|
| Awal | `[5, 1, 4, 2, 8]` | — |
| Pass 1 | `[1, 4, 2, 5, 8]` | Elemen terbesar (8) "naik" ke posisi akhir |
| Pass 2 | `[1, 2, 4, 5, 8]` | 5 sudah di posisi tepat |
| Pass 3 | `[1, 2, 4, 5, 8]` | Tidak ada penukaran → **stop lebih awal** ✅ |

## 📊 Kompleksitas

| Kasus | Waktu | Keterangan |
|-------|-------|------------|
| Terbaik | **O(n)** | Array sudah terurut (karena flag `swap`) |
| Rata-rata | **O(n²)** | — |
| Terburuk | **O(n²)** | Array terbalik urutannya |
| Ruang | **O(1)** | Sorting di tempat (*in-place*) |
