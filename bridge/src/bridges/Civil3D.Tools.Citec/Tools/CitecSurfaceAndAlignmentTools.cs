using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.EditorInput;
using Autodesk.Civil.ApplicationServices;
using Autodesk.Civil.DatabaseServices;
using Autodesk.Civil.DatabaseServices.Styles;
using Autodesk.Mcp.Sdk.Tools;
using Autodesk.Mcp.Shared.Enums;
using Civil3D.Tools.Abstractions;
using Civil3D.Tools.Citec.Dtos;

namespace Civil3D.Tools.Citec.Tools;

/// <summary>
/// Creates a TIN surface directly from a point file (.txt/.csv/.xyz) or uploaded file content,
/// dynamically resolving localized point file formats (Spanish/English).
/// </summary>
[McpTool(
    "create_surface_from_points",
    "Create Surface From Point File",
    "Creates a Civil 3D TIN surface from a point file path or uploaded content using the drawing's localized point file format.",
    Category = ToolCategory.Surfaces,
    Permission = ToolPermission.ModifyDrawing,
    Risk = ToolRisk.Medium,
    Version = "1.0.0",
    Tags = new[] { "surface", "tin", "points", "write" })]
public sealed class CreateSurfaceFromPointsTool : Civil3DToolBase<CreateSurfaceFromPointsInput, CitecOperationResultDto>
{
    /// <summary>Creates the tool.</summary>
    public CreateSurfaceFromPointsTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<CitecOperationResultDto> ExecuteToolCoreAsync(CreateSurfaceFromPointsInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        if (!input.Confirm)
        {
            throw new InvalidOperationException("Confirmation required (confirm=true) to create a TIN surface.");
        }

        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        string targetPath = input.FilePath?.Trim() ?? string.Empty;
        string? tempPath = null;
        if (string.IsNullOrWhiteSpace(targetPath) && !string.IsNullOrWhiteSpace(input.FileContent))
        {
            string ext = Path.GetExtension(input.FileName ?? ".csv");
            if (string.IsNullOrWhiteSpace(ext)) ext = ".csv";
            tempPath = Path.Combine(Path.GetTempPath(), $"c3d_pts_{Guid.NewGuid():N}{ext}");
            File.WriteAllText(tempPath, input.FileContent);
            targetPath = tempPath;
        }

        if (string.IsNullOrWhiteSpace(targetPath) || !File.Exists(targetPath))
        {
            throw new FileNotFoundException("Point file not found.", targetPath);
        }

        try
        {
            using DocumentLock _ = doc.LockDocument();
            using Transaction tr = doc.Database.TransactionManager.StartTransaction();

            PointFileFormatCollection formats = PointFileFormatCollection.GetPointFileFormats(doc.Database);
            PointFileFormat? resolvedFormat = ResolvePointFileFormat(formats, input.FormatName);
            if (resolvedFormat is null)
            {
                throw new InvalidOperationException("Could not resolve a matching point file format in this drawing.");
            }

            ObjectId styleId = ResolveSurfaceStyle(civilDoc, tr, input.StyleName);
            ObjectId surfId = styleId.IsNull
                ? TinSurface.Create(doc.Database, input.SurfaceName)
                : TinSurface.Create(input.SurfaceName, styleId);

            var surface = (TinSurface)tr.GetObject(surfId, OpenMode.ForWrite);
            if (!string.IsNullOrWhiteSpace(input.Description))
            {
                surface.Description = input.Description;
            }

            surface.PointFilesDefinition.AddPointFile(targetPath, resolvedFormat);
            surface.Rebuild();

            if (input.CreatePointGroup)
            {
                try
                {
                    CogoPointCollection.ImportPoints(targetPath, resolvedFormat, true, false, false);
                }
                catch
                {
                    // Keep surface creation successful even if duplicate point numbers occur.
                }
            }

            GeneralSurfaceProperties props = surface.GetGeneralProperties();
            tr.Commit();

            return Task.FromResult(new CitecOperationResultDto
            {
                Success = true,
                ObjectName = surface.Name,
                Handle = surface.Handle.ToString(),
                Message = $"Superficie TIN '{surface.Name}' creada usando formato '{resolvedFormat.Name}'.",
                Details = new Dictionary<string, object?>
                {
                    ["formatUsed"] = resolvedFormat.Name,
                    ["minElevation"] = props.MinimumElevation,
                    ["maxElevation"] = props.MaximumElevation,
                    ["pointsCount"] = props.NumberOfPoints,
                    ["sourceFile"] = Path.GetFileName(targetPath),
                },
            });
        }
        finally
        {
            if (tempPath is not null && File.Exists(tempPath))
            {
                try { File.Delete(tempPath); } catch { }
            }
        }
    }

    private static PointFileFormat? ResolvePointFileFormat(PointFileFormatCollection formats, string? requested)
    {
        if (!string.IsNullOrWhiteSpace(requested))
        {
            foreach (PointFileFormat f in formats)
            {
                if (string.Equals(f.Name, requested, StringComparison.OrdinalIgnoreCase)) return f;
            }
            foreach (PointFileFormat f in formats)
            {
                if (f.Name.Contains(requested, StringComparison.OrdinalIgnoreCase)) return f;
            }
        }
        // Language-neutral fallback preferring PENZD comma-delimited (ES or EN)
        foreach (PointFileFormat f in formats)
        {
            if (f.Name.Contains("PENZD", StringComparison.OrdinalIgnoreCase) &&
                (f.Name.Contains("comma", StringComparison.OrdinalIgnoreCase) || f.Name.Contains("coma", StringComparison.OrdinalIgnoreCase)))
                return f;
        }
        return formats.Count > 0 ? formats[0] : null;
    }

    private static ObjectId ResolveSurfaceStyle(CivilDocument civilDoc, Transaction tr, string? styleName)
    {
        if (!string.IsNullOrWhiteSpace(styleName))
        {
            foreach (ObjectId id in civilDoc.Styles.SurfaceStyles)
            {
                if (tr.GetObject(id, OpenMode.ForRead) is SurfaceStyle s &&
                    string.Equals(s.Name, styleName, StringComparison.OrdinalIgnoreCase))
                    return id;
            }
        }
        return civilDoc.Styles.SurfaceStyles.Count > 0 ? civilDoc.Styles.SurfaceStyles[0] : ObjectId.Null;
    }
}

/// <summary>
/// Creates a horizontal Civil 3D Alignment from a polyline identified by handle or current editor selection.
/// </summary>
[McpTool(
    "create_alignment_from_polyline",
    "Create Alignment From Polyline",
    "Creates a Civil 3D Alignment from a polyline handle or active selection with curves, starting station and ES/EN-safe styles.",
    Category = ToolCategory.Alignments,
    Permission = ToolPermission.ModifyDrawing,
    Risk = ToolRisk.Medium,
    Version = "1.0.0",
    Tags = new[] { "alignment", "polyline", "write" })]
public sealed class CreateAlignmentFromPolylineTool : Civil3DToolBase<CreateAlignmentFromPolylineInput, CitecOperationResultDto>
{
    /// <summary>Creates the tool.</summary>
    public CreateAlignmentFromPolylineTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<CitecOperationResultDto> ExecuteToolCoreAsync(CreateAlignmentFromPolylineInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        if (!input.Confirm)
        {
            throw new InvalidOperationException("Confirmation required (confirm=true) to create an alignment.");
        }

        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        using DocumentLock _ = doc.LockDocument();
        using Transaction tr = doc.Database.TransactionManager.StartTransaction();

        ObjectId plineId = ResolvePolylineId(doc, input.PolylineHandle);
        if (plineId.IsNull)
        {
            throw new InvalidOperationException("No polyline handle provided and no polyline selected in Civil 3D.");
        }

        var plOpts = new PolylineOptions
        {
            AddCurvesBetweenTangents = input.AddCurvesBetweenTangents,
            EraseExistingEntities = input.EraseExistingEntities,
            PlineId = plineId,
        };

        ObjectId layerId = ResolveLayerId(doc.Database, tr, input.LayerName);
        ObjectId styleId = ResolveFirstOrMatch<AlignmentStyle>(civilDoc.Styles.AlignmentStyles, tr, input.StyleName, s => s.Name);
        ObjectId labelSetId = ResolveFirstOrMatch<AlignmentLabelSetStyle>(civilDoc.Styles.LabelSetStyles.AlignmentLabelSetStyles, tr, input.LabelSetName, s => s.Name);

        ObjectId alignId = Alignment.Create(civilDoc, plOpts, input.AlignmentName, ObjectId.Null, layerId, styleId, labelSetId);
        var align = (Alignment)tr.GetObject(alignId, OpenMode.ForWrite);
        align.ReferencePointStation = input.StartStation;
        tr.Commit();

        return Task.FromResult(new CitecOperationResultDto
        {
            Success = true,
            ObjectName = align.Name,
            Handle = align.Handle.ToString(),
            Message = $"Alineamiento '{align.Name}' creado desde polilínea (long={align.Length:F2}).",
            Details = new Dictionary<string, object?>
            {
                ["startStation"] = align.StartingStation,
                ["endStation"] = align.EndingStation,
                ["length"] = align.Length,
            },
        });
    }

    private static ObjectId ResolvePolylineId(Document doc, string? handleHex)
    {
        if (!string.IsNullOrWhiteSpace(handleHex))
        {
            long val = Convert.ToInt64(handleHex.Trim(), 16);
            var h = new Handle(val);
            if (doc.Database.TryGetObjectId(h, out ObjectId id)) return id;
        }
        PromptSelectionResult psr = doc.Editor.SelectImplied();
        if (psr.Status == PromptStatus.OK && psr.Value is not null && psr.Value.Count > 0)
        {
            return psr.Value[0].ObjectId;
        }
        return ObjectId.Null;
    }

    private static ObjectId ResolveLayerId(Database db, Transaction tr, string? layerName)
    {
        if (!string.IsNullOrWhiteSpace(layerName) &&
            tr.GetObject(db.LayerTableId, OpenMode.ForRead) is LayerTable lt &&
            lt.Has(layerName))
            return lt[layerName];
        return db.Clayer;
    }

    private static ObjectId ResolveFirstOrMatch<T>(IEnumerable<ObjectId> ids, Transaction tr, string? requested, Func<T, string> nameSelector) where T : Autodesk.AutoCAD.DatabaseServices.DBObject
    {
        ObjectId first = ObjectId.Null;
        foreach (ObjectId id in ids)
        {
            if (first.IsNull) first = id;
            if (!string.IsNullOrWhiteSpace(requested) &&
                tr.GetObject(id, OpenMode.ForRead) is T obj &&
                string.Equals(nameSelector(obj), requested, StringComparison.OrdinalIgnoreCase))
                return id;
        }
        return first;
    }
}
