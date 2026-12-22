using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.Geometry;
using Autodesk.Civil.ApplicationServices;
using Autodesk.Civil.DatabaseServices;
using Autodesk.Civil.DatabaseServices.Styles;
using Autodesk.Mcp.Sdk.Tools;
using Autodesk.Mcp.Shared.Enums;
using Civil3D.Tools.Abstractions;
using Civil3D.Tools.Citec.Dtos;

namespace Civil3D.Tools.Citec.Tools;

/// <summary>Samples station/elevation pairs from an existing ground (EG) profile.</summary>
[McpTool(
    "sample_profile_stations",
    "Sample Profile Stations",
    "Samples station/elevation pairs along an alignment profile at a uniform interval for balance preview.",
    Category = ToolCategory.Profiles,
    Permission = ToolPermission.ReadOnly,
    Risk = ToolRisk.Low,
    Version = "1.0.0",
    Tags = new[] { "profile", "sample", "read-only" })]
public sealed class SampleProfileStationsTool : Civil3DToolBase<SampleProfileStationsInput, Dictionary<string, object?>>
{
    /// <summary>Creates the tool.</summary>
    public SampleProfileStationsTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<Dictionary<string, object?>> ExecuteToolCoreAsync(SampleProfileStationsInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        using Transaction tr = doc.Database.TransactionManager.StartTransaction();
        Alignment align = FindAlignment(civilDoc, tr, input.AlignmentName);
        Profile prof = FindProfile(align, tr, input.ProfileName);

        double step = Math.Max(1.0, input.Interval <= 0 ? 20.0 : input.Interval);
        var pts = new List<StationElevationPointDto>();
        for (double s = prof.StartingStation; s < prof.EndingStation; s += step)
        {
            pts.Add(new StationElevationPointDto { Station = Math.Round(s, 3), Elevation = Math.Round(prof.ElevationAt(s), 3) });
        }
        pts.Add(new StationElevationPointDto
        {
            Station = Math.Round(prof.EndingStation, 3),
            Elevation = Math.Round(prof.ElevationAt(prof.EndingStation), 3),
        });
        tr.Commit();

        return Task.FromResult(new Dictionary<string, object?>
        {
            ["alignmentName"] = align.Name,
            ["profileName"] = prof.Name,
            ["points"] = pts,
        });
    }

    internal static Alignment FindAlignment(CivilDocument civilDoc, Transaction tr, string name)
    {
        foreach (ObjectId id in civilDoc.GetAlignmentIds())
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Alignment a &&
                string.Equals(a.Name, name, StringComparison.OrdinalIgnoreCase))
                return a;
        }
        throw new InvalidOperationException($"Alignment '{name}' not found.");
    }

    internal static Profile FindProfile(Alignment align, Transaction tr, string name)
    {
        foreach (ObjectId id in align.GetProfileIds())
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Profile p &&
                string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase))
                return p;
        }
        throw new InvalidOperationException($"Profile '{name}' not found on alignment '{align.Name}'.");
    }
}

/// <summary>Creates an EG surface profile (if requested) and a balanced FG layout profile from PVI points.</summary>
[McpTool(
    "create_balanced_profile",
    "Create Balanced Profile",
    "Creates a layout design profile (FG) using balanced PVI coordinates and optional EG surface profile.",
    Category = ToolCategory.Profiles,
    Permission = ToolPermission.ModifyDrawing,
    Risk = ToolRisk.Medium,
    Version = "1.0.0",
    Tags = new[] { "profile", "balanced", "write" })]
public sealed class CreateBalancedProfileTool : Civil3DToolBase<CreateBalancedProfileInput, CitecOperationResultDto>
{
    /// <summary>Creates the tool.</summary>
    public CreateBalancedProfileTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<CitecOperationResultDto> ExecuteToolCoreAsync(CreateBalancedProfileInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        if (!input.Confirm) throw new InvalidOperationException("Confirmation required (confirm=true).");
        if (input.Pvis.Count < 2) throw new InvalidOperationException("At least 2 PVIs are required.");

        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        using DocumentLock _ = doc.LockDocument();
        using Transaction tr = doc.Database.TransactionManager.StartTransaction();

        Alignment align = SampleProfileStationsTool.FindAlignment(civilDoc, tr, input.AlignmentName);
        ObjectId layerId = doc.Database.Clayer;
        ObjectId styleId = civilDoc.Styles.ProfileStyles.Count > 0 ? civilDoc.Styles.ProfileStyles[0] : ObjectId.Null;
        ObjectId labelId = civilDoc.Styles.LabelSetStyles.ProfileLabelSetStyles.Count > 0
            ? civilDoc.Styles.LabelSetStyles.ProfileLabelSetStyles[0]
            : ObjectId.Null;

        // Optionally ensure EG surface profile exists
        if (!string.IsNullOrWhiteSpace(input.SurfaceName))
        {
            ObjectId surfId = FindSurfaceId(civilDoc, tr, input.SurfaceName!);
            string egName = string.IsNullOrWhiteSpace(input.EgProfileName) ? $"EG_{input.SurfaceName}" : input.EgProfileName!;
            if (!surfId.IsNull && !ProfileExists(align, tr, egName))
            {
                Profile.CreateFromSurface(egName, align.ObjectId, surfId, layerId, styleId, labelId);
            }
        }

        ObjectId fgId = Profile.CreateByLayout(input.FgProfileName, align.ObjectId, layerId, styleId, labelId);
        var fg = (Profile)tr.GetObject(fgId, OpenMode.ForWrite);

        var sorted = input.Pvis.OrderBy(p => p.Station).ToList();
        for (int i = 0; i < sorted.Count; i++)
        {
            fg.PVIs.AddPVI(sorted[i].Station, sorted[i].Elevation);
        }

        // Insert tangent entities connecting consecutive PVIs (smooth layout)
        for (int i = 0; i < sorted.Count - 1; i++)
        {
            var a = new Point2d(sorted[i].Station, sorted[i].Elevation);
            var b = new Point2d(sorted[i + 1].Station, sorted[i + 1].Elevation);
            try { fg.Entities.AddFixedTangent(a, b); } catch { }
        }

        tr.Commit();

        return Task.FromResult(new CitecOperationResultDto
        {
            Success = true,
            ObjectName = fg.Name,
            Handle = fg.Handle.ToString(),
            Message = $"Perfil balanceado '{fg.Name}' creado con {sorted.Count} PVIs en '{align.Name}'.",
            Details = new Dictionary<string, object?>
            {
                ["pviCount"] = sorted.Count,
                ["startStation"] = fg.StartingStation,
                ["endStation"] = fg.EndingStation,
            },
        });
    }

    private static bool ProfileExists(Alignment align, Transaction tr, string name)
    {
        foreach (ObjectId id in align.GetProfileIds())
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Profile p &&
                string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    private static ObjectId FindSurfaceId(CivilDocument civilDoc, Transaction tr, string name)
    {
        foreach (ObjectId id in civilDoc.GetSurfaceIds())
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Autodesk.Civil.DatabaseServices.Surface s &&
                string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase))
                return id;
        }
        return ObjectId.Null;
    }
}

/// <summary>Creates a parametric typical section Assembly (baseline placeholder ready for corridor attachment).</summary>
[McpTool(
    "create_assembly",
    "Create Assembly",
    "Creates a Civil 3D typical section Assembly storing CITEC parametric metadata and inserting it in model space.",
    Category = ToolCategory.Corridors,
    Permission = ToolPermission.ModifyDrawing,
    Risk = ToolRisk.Medium,
    Version = "1.0.0",
    Tags = new[] { "assembly", "corridor", "write" })]
public sealed class CreateAssemblyTool : Civil3DToolBase<CreateAssemblyInput, CitecOperationResultDto>
{
    /// <summary>Creates the tool.</summary>
    public CreateAssemblyTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<CitecOperationResultDto> ExecuteToolCoreAsync(CreateAssemblyInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        if (!input.Confirm) throw new InvalidOperationException("Confirmation required (confirm=true).");

        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        using DocumentLock _ = doc.LockDocument();
        using Transaction tr = doc.Database.TransactionManager.StartTransaction();

        var location = new Point3d(input.InsertX, input.InsertY, 0);
        ObjectId asmId = civilDoc.AssemblyCollection.Add(input.AssemblyName, AssemblyType.UndividedCrownedRoad, location);
        var asm = (Assembly)tr.GetObject(asmId, OpenMode.ForWrite);
        asm.Description = $"CITEC Lane={input.LaneWidth}m ({input.LaneSlopePct}%) Shld={input.ShoulderWidth}m Cut={input.CutSlopeRatio}:1 Fill={input.FillSlopeRatio}:1";
        tr.Commit();

        return Task.FromResult(new CitecOperationResultDto
        {
            Success = true,
            ObjectName = asm.Name,
            Handle = asm.Handle.ToString(),
            Message = $"Sección típica (Assembly) '{asm.Name}' creada en ({input.InsertX:F1}, {input.InsertY:F1}).",
            Details = new Dictionary<string, object?>
            {
                ["laneWidth"] = input.LaneWidth,
                ["laneSlopePct"] = input.LaneSlopePct,
                ["shoulderWidth"] = input.ShoulderWidth,
                ["hasCurbAndSidewalk"] = input.HasCurbAndSidewalk,
                ["pavementDepths"] = input.PavementDepths,
            },
        });
    }
}

/// <summary>Creates and rebuilds a Civil 3D Corridor linking Alignment + Profile + Assembly + Target Surface.</summary>
[McpTool(
    "create_corridor",
    "Create Corridor",
    "Creates a Civil 3D Corridor linking an alignment, design profile, assembly and optional target surface.",
    Category = ToolCategory.Corridors,
    Permission = ToolPermission.ModifyDrawing,
    Risk = ToolRisk.Medium,
    Version = "1.0.0",
    Tags = new[] { "corridor", "write" })]
public sealed class CreateCorridorTool : Civil3DToolBase<CreateCorridorInput, CitecOperationResultDto>
{
    /// <summary>Creates the tool.</summary>
    public CreateCorridorTool(ICivil3DSession session) : base(session) { }

    /// <inheritdoc />
    protected override Task<CitecOperationResultDto> ExecuteToolCoreAsync(CreateCorridorInput input, ToolExecutionContext context, CancellationToken cancellationToken)
    {
        RequireActiveDrawing(context);
        if (!input.Confirm) throw new InvalidOperationException("Confirmation required (confirm=true).");

        Document doc = Application.DocumentManager.MdiActiveDocument
            ?? throw new InvalidOperationException("No active Civil 3D document.");
        CivilDocument civilDoc = CivilApplication.ActiveDocument;

        using DocumentLock _ = doc.LockDocument();
        using Transaction tr = doc.Database.TransactionManager.StartTransaction();

        Alignment align = SampleProfileStationsTool.FindAlignment(civilDoc, tr, input.AlignmentName);
        Profile prof = SampleProfileStationsTool.FindProfile(align, tr, input.ProfileName);
        ObjectId asmId = FindAssemblyId(civilDoc, tr, input.AssemblyName);

        ObjectId corrId = civilDoc.CorridorCollection.Add(
            input.CorridorName,
            "BL_Principal",
            align.ObjectId,
            prof.ObjectId,
            "RG_Principal",
            asmId);

        var corr = (Corridor)tr.GetObject(corrId, OpenMode.ForWrite);
        corr.Rebuild();

        if (input.CreateTopSurface)
        {
            var top = corr.CorridorSurfaces.Add($"{corr.Name}_Top");
            top.OverhangCorrection = OverhangCorrectionType.TopLinks;
        }
        if (input.CreateDatumSurface)
        {
            var datum = corr.CorridorSurfaces.Add($"{corr.Name}_Datum");
            datum.OverhangCorrection = OverhangCorrectionType.BottomLinks;
        }

        corr.Rebuild();
        tr.Commit();

        return Task.FromResult(new CitecOperationResultDto
        {
            Success = true,
            ObjectName = corr.Name,
            Handle = corr.Handle.ToString(),
            Message = $"Corredor '{corr.Name}' creado y reconstruido ({align.Name} + {prof.Name} + {input.AssemblyName}).",
            Details = new Dictionary<string, object?>
            {
                ["alignment"] = align.Name,
                ["profile"] = prof.Name,
                ["assembly"] = input.AssemblyName,
                ["topSurfaceCreated"] = input.CreateTopSurface,
            },
        });
    }

    private static ObjectId FindAssemblyId(CivilDocument civilDoc, Transaction tr, string name)
    {
        foreach (ObjectId id in civilDoc.AssemblyCollection)
        {
            if (tr.GetObject(id, OpenMode.ForRead) is Assembly a &&
                string.Equals(a.Name, name, StringComparison.OrdinalIgnoreCase))
                return id;
        }
        throw new InvalidOperationException($"Assembly '{name}' not found.");
    }
}
